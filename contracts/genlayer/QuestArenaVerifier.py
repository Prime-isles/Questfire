# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

from genlayer import *
import json
from urllib.parse import urlparse


MAX_FETCH_TEXT_CHARS = 12_000
MAX_FETCH_HTML_CHARS = 12_000


def _clip_text(value: str, limit: int) -> str:
    if not value:
        return ""
    clipped = " ".join(value.split())
    if len(clipped) <= limit:
        return clipped
    return clipped[:limit]


def _normalize_public_url(url: str) -> str:
    normalized = (url or "").strip()
    if not normalized:
        return ""

    parsed = urlparse(normalized)
    if not parsed.scheme or not parsed.netloc:
        return normalized

    query = f"?{parsed.query}" if parsed.query else ""
    return f"{parsed.scheme}://{parsed.netloc}{parsed.path}{query}"


def _fetch_public_evidence_context(url: str) -> dict:
    normalized_url = _normalize_public_url(url)
    if not normalized_url:
        return {
            "normalized_url": "",
            "fetched": False,
            "text_excerpt": "",
            "html_excerpt": "",
            "errors": ["No public URL was provided."],
        }

    errors = []
    text_excerpt = ""
    html_excerpt = ""

    try:
        response = gl.nondet.web.get(normalized_url)
        body = response.body.decode("utf-8", errors="ignore")
        text_excerpt = _clip_text(body, MAX_FETCH_TEXT_CHARS)
    except Exception as error:
        errors.append(f"text fetch failed: {error}")

    try:
        rendered_html = gl.nondet.web.render(normalized_url, mode="html")
        html_excerpt = _clip_text(rendered_html, MAX_FETCH_HTML_CHARS)
    except Exception as error:
        errors.append(f"html render failed: {error}")

    return {
        "normalized_url": normalized_url,
        "fetched": bool(text_excerpt or html_excerpt),
        "text_excerpt": text_excerpt,
        "html_excerpt": html_excerpt,
        "errors": errors,
    }


class QuestArenaVerifier(gl.Contract):
    quests: TreeMap[str, str]
    submission_results: TreeMap[str, str]

    def __init__(self):
        pass

    @gl.public.write
    def register_quest(self, quest_id: str, quest_spec_json: str) -> None:
        """
        quest_spec_json should be stable JSON describing:
        {
          "title": "...",
          "objective": "...",
          "acceptance_criteria": ["...", "..."],
          "verification_guidance": ["...", "..."],
          "evidence_type": "text|url|image|video",
          "brand_context": "...",
          "reward_token_symbol": "USDC|EURC",
          "start_at": "...",
          "end_at": "...",
          "max_attempts_per_participant": 1,
          "text_minimum_words": 0,
          "text_maximum_words": 50
        }
        """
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

        quest_spec = json.loads(self.quests[quest_id])
        submission_payload = json.loads(submission_payload_json)
        evidence_type = submission_payload.get("type", "")
        evidence_url = submission_payload.get("url", "")
        evidence_text = submission_payload.get("text", "")
        fetched_context = _fetch_public_evidence_context(evidence_url) if evidence_url else {
            "normalized_url": "",
            "fetched": False,
            "text_excerpt": "",
            "html_excerpt": "",
            "errors": [],
        }

        def leader_fn():
            prompt = f"""
You are validating a Questfire quest submission.

Quest title: {quest_spec.get("title", "")}
Quest objective: {quest_spec.get("objective", "")}
Required evidence type: {quest_spec.get("evidence_type", "")}
Acceptance criteria: {json.dumps(quest_spec.get("acceptance_criteria", []), sort_keys=True)}
Verification guidance: {json.dumps(quest_spec.get("verification_guidance", []), sort_keys=True)}
Brand context: {quest_spec.get("brand_context", "")}
Participant address: {participant_address}
Submission payload JSON: {json.dumps(submission_payload, sort_keys=True)}
Submission evidence type: {evidence_type}
Submission evidence URL: {evidence_url}
Submission evidence text: {evidence_text}
Fetched public evidence context JSON: {json.dumps(fetched_context, sort_keys=True)}

Return JSON with this exact schema:
{{
  "status": "approved" | "rejected",
  "confidence": 0.0,
  "reason": "short explanation",
  "summary": "normalized one-line summary",
  "verification_mode": "payload-only" | "fetched-url",
  "verified_url": "normalized public URL or empty string"
}}

Rules:
- Judge the quest against the actual task, not just against whether the participant manually pasted a screenshot or copied metrics into the textbox.
- If a public URL is provided, inspect the fetched page context and use it as primary evidence for claims about the linked content.
- Do not reject solely because the participant only pasted a URL when the quest itself asks for a URL submission whose contents can be checked by opening that URL.
- If the URL is an X/Twitter post and the public page exposes a view count, treat that public view count as the observable impression count unless the quest explicitly says otherwise.
- Reject when the fetched content, the payload, or the available public signals do not support the requirement, or when the relevant fact is not publicly confirmable.
- Keep the reason specific about what was or was not confirmed.
"""
            return gl.nondet.exec_prompt(prompt, response_format="json")

        def validator_fn(leaders_res) -> bool:
            if not isinstance(leaders_res, gl.vm.Return):
                return False

            leader_data = leaders_res.calldata
            if leader_data["status"] not in ["approved", "rejected"]:
                return False
            if not isinstance(leader_data["reason"], str):
                return False
            if not isinstance(leader_data["summary"], str):
                return False
            if not isinstance(leader_data["confidence"], (int, float)):
                return False
            if leader_data.get("verification_mode") not in ["payload-only", "fetched-url"]:
                return False
            if not isinstance(leader_data.get("verified_url", ""), str):
                return False

            review_prompt = f"""
You are a validator checking whether a leader's Questfire verification result is acceptable.

Quest title: {quest_spec.get("title", "")}
Quest objective: {quest_spec.get("objective", "")}
Acceptance criteria: {json.dumps(quest_spec.get("acceptance_criteria", []), sort_keys=True)}
Verification guidance: {json.dumps(quest_spec.get("verification_guidance", []), sort_keys=True)}
Submission payload JSON: {json.dumps(submission_payload, sort_keys=True)}
Fetched public evidence context JSON: {json.dumps(fetched_context, sort_keys=True)}
Proposed result: {json.dumps(leader_data, sort_keys=True)}

Answer with JSON:
{{
  "accept": true | false
}}

Accept if the proposed result is reasonable for the quest instructions, the submitted payload, and the fetched public evidence context.
Do not reject solely because the participant submitted only a URL when the URL itself can be inspected for the required fact.
"""
            validator_result = gl.nondet.exec_prompt(review_prompt, response_format="json")
            return bool(validator_result["accept"])

        decision = gl.vm.run_nondet_unsafe(leader_fn, validator_fn)
        self.submission_results[submission_id] = json.dumps(
            {
                "quest_id": quest_id,
                "participant_address": participant_address,
                "submission_payload_json": submission_payload_json,
                "decision": decision,
            },
            sort_keys=True,
        )

        return self.submission_results[submission_id]

    @gl.public.view
    def get_quest(self, quest_id: str) -> str:
        return self.quests.get(quest_id, "")

    @gl.public.view
    def get_submission_result(self, submission_id: str) -> str:
        return self.submission_results.get(submission_id, "")
