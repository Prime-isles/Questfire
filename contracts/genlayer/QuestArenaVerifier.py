# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

from genlayer import *
import hashlib
import json
import re
from urllib.parse import urlparse


ARC_TESTNET_CHAIN_ID = 5042002
ARC_RPC_URL = "https://rpc.testnet.arc.network"
MAX_URL_TEXT_CHARS = 6000
MAX_NOTE_CHARS = 2000
MAX_IMAGE_BYTES = 2


def _safe_json_loads(raw: str):
    try:
        return json.loads(raw)
    except Exception:
        return {}


def _string_dict(value):
    if isinstance(value, dict):
        return value
    return {}


def _string_list(value):
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip() != ""]
    return []


def _normalize_text(value: str) -> str:
    return " ".join((value or "").strip().split())


def _clip_text(value: str, limit: int) -> str:
    normalized = _normalize_text(value)
    if len(normalized) <= limit:
        return normalized
    return normalized[:limit]


def _safe_float(value, fallback: float) -> float:
    try:
        return float(value)
    except Exception:
        return fallback


def _stable_hash(value: str) -> str:
    return hashlib.sha256(_normalize_text(value).lower().encode("utf-8")).hexdigest()


def _is_http_url(value: str) -> bool:
    try:
        parsed = urlparse(value)
        return parsed.scheme in ["http", "https"] and parsed.netloc != ""
    except Exception:
        return False


def _resolver_entries(verification_context: dict) -> list:
    resolvers = verification_context.get("resolvers", [])
    if isinstance(resolvers, list):
        return [item for item in resolvers if isinstance(item, dict)]
    return []


def _find_resolver(verification_context: dict, kind: str):
    for resolver in _resolver_entries(verification_context):
        if str(resolver.get("kind", "")).strip() == kind:
            return resolver
    return {}


def _fetch_text_from_url(url: str) -> dict:
    if not _is_http_url(url):
        return {
            "accessible": False,
            "canonical_url": "",
            "text_excerpt": "",
            "text_hash": _stable_hash(""),
            "status_code": 0,
        }

    try:
        html = gl.nondet.web.render(url, mode="html")
        response = gl.nondet.web.request(url, method="GET")
        body = ""
        if isinstance(response.body, bytes):
            body = response.body.decode("utf-8", errors="ignore")
        html_excerpt = _clip_text(str(html), MAX_URL_TEXT_CHARS)
        text_excerpt = _clip_text(body or html_excerpt, MAX_URL_TEXT_CHARS)
        return {
            "accessible": True,
            "canonical_url": url,
            "text_excerpt": text_excerpt,
            "text_hash": _stable_hash(text_excerpt),
            "status_code": int(getattr(response, "status_code", 0)),
        }
    except Exception as error:
        return {
            "accessible": False,
            "canonical_url": url,
            "text_excerpt": "",
            "text_hash": _stable_hash(""),
            "status_code": 0,
            "error": str(error),
        }


def _fetch_arc_transaction(tx_hash: str, chain_id: int, verification_context: dict) -> dict:
    if tx_hash == "":
        return {
            "present": False,
            "accessible": False,
            "transaction_hash": "",
        }

    resolver = _find_resolver(verification_context, "arc_rpc_transaction")
    if resolver:
        return {
            "present": True,
            "accessible": str(resolver.get("status", "")) == "ok",
            "transaction_hash": tx_hash,
            "chain_id": int(resolver.get("chain_id", chain_id)),
            "transaction": _string_dict(resolver.get("transaction", {})),
            "receipt": _string_dict(resolver.get("receipt", {})),
            "block": _string_dict(resolver.get("block", {})),
            "resolver_status": str(resolver.get("status", "")),
        }

    if chain_id != ARC_TESTNET_CHAIN_ID:
        return {
            "present": True,
            "accessible": False,
            "transaction_hash": tx_hash,
            "chain_id": chain_id,
            "resolver_status": "unsupported_chain",
        }

    def _rpc_request(method: str, params: list):
        response = gl.nondet.web.request(
            ARC_RPC_URL,
            method="POST",
            body={
                "jsonrpc": "2.0",
                "id": 1,
                "method": method,
                "params": params,
            },
        )
        if response.status_code >= 400:
            raise gl.vm.UserError("Arc RPC returned status " + str(response.status_code))
        parsed = _safe_json_loads(response.body.decode("utf-8"))
        return parsed.get("result", None)

    try:
        tx = _string_dict(_rpc_request("eth_getTransactionByHash", [tx_hash]))
        receipt = _string_dict(_rpc_request("eth_getTransactionReceipt", [tx_hash]))
        block_number = str(tx.get("blockNumber", receipt.get("blockNumber", "")))
        block = _string_dict(_rpc_request("eth_getBlockByNumber", [block_number, False])) if block_number != "" else {}
        return {
            "present": True,
            "accessible": len(tx) > 0,
            "transaction_hash": tx_hash,
            "chain_id": chain_id,
            "transaction": {
                "hash": str(tx.get("hash", tx_hash)),
                "from": str(tx.get("from", "")),
                "to": str(tx.get("to", "")),
                "value": str(tx.get("value", "0x0")),
                "nonce": str(tx.get("nonce", "0x0")),
                "input_prefix": str(tx.get("input", ""))[:138],
                "block_number": block_number,
            },
            "receipt": {
                "status": str(receipt.get("status", "")),
                "block_number": str(receipt.get("blockNumber", "")),
                "gas_used": str(receipt.get("gasUsed", "")),
                "contract_address": str(receipt.get("contractAddress", "")),
                "logs_count": len(receipt.get("logs", [])) if isinstance(receipt.get("logs", []), list) else 0,
            },
            "block": {
                "number": str(block.get("number", "")),
                "timestamp": str(block.get("timestamp", "")),
            },
            "resolver_status": "live_rpc",
        }
    except Exception as error:
        return {
            "present": True,
            "accessible": False,
            "transaction_hash": tx_hash,
            "chain_id": chain_id,
            "resolver_status": "error",
            "error": str(error),
        }


def _analyze_images(image_urls: list) -> tuple[dict, list]:
    image_bytes = []
    fetched_urls = []

    for url in image_urls[:MAX_IMAGE_BYTES]:
        if not _is_http_url(url):
            continue
        try:
            response = gl.nondet.web.request(url, method="GET")
            if response.status_code < 400 and isinstance(response.body, bytes):
                image_bytes.append(response.body)
                fetched_urls.append(url)
        except Exception:
            continue

    if len(image_bytes) == 0:
        return (
            {
                "present": len(image_urls) > 0,
                "accessible": False,
                "count": 0,
                "used_urls": [],
                "analysis": {},
            },
            [],
        )

    analysis = gl.nondet.exec_prompt(
        """
You are summarizing uploaded proof images for a quest verifier.

Return strict JSON:
{
  "contains_relevant_proof": true,
  "contains_readable_text": true,
  "contains_wallet_or_tx_ui": false,
  "contains_social_post_or_webpage": false,
  "observations": ["short fact", "short fact"],
  "summary": "one short sentence"
}

Rules:
- Describe only high-confidence visual facts.
- Keep observations short and concrete.
- If the images are blurry or unusable, set contains_relevant_proof to false and say so in summary.
""",
        images=image_bytes,
        response_format="json",
    )

    return (
        {
            "present": True,
            "accessible": True,
            "count": len(image_bytes),
            "used_urls": fetched_urls,
            "analysis": analysis,
        },
        image_bytes,
    )


def _build_evidence_bundle(quest_spec: dict, participant_address: str, submission_payload: dict) -> tuple[dict, list]:
    verification_context = _string_dict(submission_payload.get("verification_context", {}))
    url = str(submission_payload.get("url", "")).strip()
    text = _clip_text(str(submission_payload.get("text", "")), MAX_URL_TEXT_CHARS)
    note = _clip_text(str(submission_payload.get("note", "")), MAX_NOTE_CHARS)
    image_urls = _string_list(submission_payload.get("image_urls", submission_payload.get("imageUrls", [])))
    tx_hash = str(submission_payload.get("transaction_hash", submission_payload.get("transactionHash", ""))).strip()
    chain_id = int(submission_payload.get("chain_id", submission_payload.get("chainId", ARC_TESTNET_CHAIN_ID)))

    url_evidence = _fetch_text_from_url(url) if url != "" else {
        "accessible": False,
        "canonical_url": "",
        "text_excerpt": "",
        "text_hash": _stable_hash(""),
        "status_code": 0,
    }
    tx_evidence = _fetch_arc_transaction(tx_hash, chain_id, verification_context)
    image_evidence, image_bytes = _analyze_images(image_urls)
    x_resolver = _find_resolver(verification_context, "x_api_public_metrics")

    source_tags = []
    if url != "":
        source_tags.append("url")
    if text != "":
        source_tags.append("text")
    if note != "":
        source_tags.append("note")
    if tx_hash != "":
        source_tags.append("transaction")
    if len(image_urls) > 0:
        source_tags.append("image")

    evidence_signature = _stable_hash(
        json.dumps(
            {
                "quest_id": str(quest_spec.get("questId", quest_spec.get("quest_id", ""))),
                "participant_address": participant_address,
                "source_tags": source_tags,
                "url_hash": url_evidence.get("text_hash", ""),
                "tx_hash": tx_hash,
                "tx_status": str(tx_evidence.get("receipt", {}).get("status", "")),
                "image_count": image_evidence.get("count", 0),
                "resolver_statuses": [str(item.get("status", "")) for item in _resolver_entries(verification_context)],
            },
            sort_keys=True,
        )
    )

    verification_mode = "payload-only"
    if url_evidence.get("accessible", False) and tx_evidence.get("accessible", False):
        verification_mode = "mixed"
    elif tx_evidence.get("accessible", False):
        verification_mode = "arc-transaction"
    elif image_evidence.get("accessible", False):
        verification_mode = "image-analysis"
    elif url_evidence.get("accessible", False):
        verification_mode = "web-render"
    elif x_resolver:
        verification_mode = "resolver-context"

    return (
        {
            "quest_title": str(quest_spec.get("title", "")),
            "quest_objective": str(quest_spec.get("objective", "")),
            "evidence_type": str(quest_spec.get("evidence_type", quest_spec.get("evidenceType", ""))),
            "accepted_evidence_inputs": _string_list(
                quest_spec.get("accepted_evidence_inputs", quest_spec.get("acceptedEvidenceInputs", []))
            ),
            "url_required": bool(quest_spec.get("url_required", quest_spec.get("urlRequired", False))),
            "supports_image_evidence": bool(
                quest_spec.get("supports_image_evidence", quest_spec.get("supportsImageEvidence", False))
            ),
            "supports_transaction_evidence": bool(
                quest_spec.get("supports_transaction_evidence", quest_spec.get("supportsTransactionEvidence", True))
            ),
            "acceptance_criteria": quest_spec.get("acceptance_criteria", quest_spec.get("acceptanceCriteria", [])),
            "verification_guidance": quest_spec.get("verification_guidance", quest_spec.get("verificationGuidance", [])),
            "participant_address": participant_address,
            "submission_payload": submission_payload,
            "text_excerpt": text,
            "note_excerpt": note,
            "url_evidence": url_evidence,
            "image_evidence": image_evidence,
            "transaction_evidence": tx_evidence,
            "resolver_context": {
                "source": str(verification_context.get("source", "")),
                "resolvers": _resolver_entries(verification_context),
            },
            "verification_mode": verification_mode,
            "evidence_signature": evidence_signature,
        },
        image_bytes,
    )


def _decision_prompt(evidence_bundle: dict) -> str:
    return f"""
You are verifying whether a QuestFire quest submission should be approved.

Quest title: {evidence_bundle.get("quest_title", "")}
Quest objective: {evidence_bundle.get("quest_objective", "")}
Evidence type: {evidence_bundle.get("evidence_type", "")}
Accepted evidence inputs: {json.dumps(evidence_bundle.get("accepted_evidence_inputs", []), sort_keys=True)}
URL required: {json.dumps(evidence_bundle.get("url_required", False))}
Supports image evidence: {json.dumps(evidence_bundle.get("supports_image_evidence", False))}
Supports transaction evidence: {json.dumps(evidence_bundle.get("supports_transaction_evidence", True))}
Acceptance criteria: {json.dumps(evidence_bundle.get("acceptance_criteria", []), sort_keys=True)}
Verification guidance: {json.dumps(evidence_bundle.get("verification_guidance", []), sort_keys=True)}

Participant address: {evidence_bundle.get("participant_address", "")}
Submission payload: {json.dumps(evidence_bundle.get("submission_payload", {}), sort_keys=True)}
Text excerpt: {evidence_bundle.get("text_excerpt", "")}
Note excerpt: {evidence_bundle.get("note_excerpt", "")}
URL evidence: {json.dumps(evidence_bundle.get("url_evidence", {}), sort_keys=True)}
Transaction evidence: {json.dumps(evidence_bundle.get("transaction_evidence", {}), sort_keys=True)}
Image evidence: {json.dumps(evidence_bundle.get("image_evidence", {}), sort_keys=True)}
Resolver context: {json.dumps(evidence_bundle.get("resolver_context", {}), sort_keys=True)}

Return strict JSON:
{{
  "status": "approved" | "rejected",
  "confidence": 0.0,
  "reason": "short explanation",
  "summary": "one-line summary"
}}

Rules:
- Judge the quest against the real objective, not against a rigid URL-only template.
- Do not require a URL unless the quest objective clearly requires it or URL required is true.
- Arc transaction evidence is first-class evidence when present and readable.
- Image evidence is first-class evidence when present and readable.
- Mixed evidence is valid if together it is enough to verify the task confidently.
- Reject if the evidence is insufficient, contradictory, or unrelated to the quest objective.
- Keep the output concise and specific.
"""


class QuestArenaVerifier(gl.Contract):
    quests: TreeMap[str, str]
    submission_results: TreeMap[str, str]

    def __init__(self):
        self.quests = TreeMap()
        self.submission_results = TreeMap()

    @gl.public.write
    def register_quest(self, quest_id: str, quest_spec_json: str) -> None:
        self.quests[quest_id] = quest_spec_json

    @gl.public.write
    def verify_submission(
        self,
        submission_id: str,
        quest_id: str,
        participant_address: str,
        submission_payload_json: str,
    ) -> str:
        if quest_id not in self.quests:
            raise gl.vm.UserError("unknown quest")

        quest_spec = _safe_json_loads(self.quests[quest_id])
        submission_payload = _safe_json_loads(submission_payload_json)

        def leader_fn():
            evidence_bundle, image_bytes = _build_evidence_bundle(
                quest_spec,
                participant_address,
                submission_payload,
            )
            decision = gl.nondet.exec_prompt(
                _decision_prompt(evidence_bundle),
                images=image_bytes,
                response_format="json",
            )
            return {
                "decision": {
                    "status": str(decision.get("status", "rejected")),
                    "confidence": _safe_float(decision.get("confidence", 0.5), 0.5),
                    "reason": _clip_text(str(decision.get("reason", "Insufficient evidence.")), 400),
                    "summary": _clip_text(str(decision.get("summary", "Submission review complete.")), 200),
                },
                "verification_mode": str(evidence_bundle.get("verification_mode", "payload-only")),
                "evidence_signature": str(evidence_bundle.get("evidence_signature", "")),
                "evidence": evidence_bundle,
            }

        def validator_fn(leaders_res) -> bool:
            if not isinstance(leaders_res, gl.vm.Return):
                return False

            leader = leaders_res.calldata
            if not isinstance(leader, dict):
                return False
            if not isinstance(leader.get("decision", {}), dict):
                return False
            if leader["decision"].get("status") not in ["approved", "rejected"]:
                return False

            mine = leader_fn()
            return (
                leader["decision"]["status"] == mine["decision"]["status"]
                and leader.get("verification_mode", "") == mine.get("verification_mode", "")
                and leader.get("evidence_signature", "") == mine.get("evidence_signature", "")
            )

        result = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

        output = {
            "quest_id": quest_id,
            "participant_address": participant_address,
            "submission_payload_json": submission_payload_json,
            "evidence": result.get("evidence", {}),
            "decision": {
                "status": str(result.get("decision", {}).get("status", "rejected")),
                "confidence": _safe_float(result.get("decision", {}).get("confidence", 0.5), 0.5),
                "reason": str(result.get("decision", {}).get("reason", "Insufficient evidence.")),
                "summary": str(result.get("decision", {}).get("summary", "Submission review complete.")),
                "verification_mode": str(result.get("verification_mode", "payload-only")),
                "evidence_signature": str(result.get("evidence_signature", "")),
            },
        }

        self.submission_results[submission_id] = json.dumps(output, sort_keys=True)
        return self.submission_results[submission_id]

    @gl.public.view
    def get_quest(self, quest_id: str) -> str:
        return self.quests.get(quest_id, "")

    @gl.public.view
    def get_submission_result(self, submission_id: str) -> str:
        return self.submission_results.get(submission_id, "")
