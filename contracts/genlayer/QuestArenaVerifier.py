# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

from genlayer import *
import json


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

        def leader_fn():
            prompt = f"""
You are validating a Questfire quest submission.

Quest title: {quest_spec.get("title", "")}
Quest objective: {quest_spec.get("objective", "")}
Required evidence type: {quest_spec.get("evidence_type", "")}
Acceptance criteria: {json.dumps(quest_spec.get("acceptance_criteria", []), sort_keys=True)}
Brand context: {quest_spec.get("brand_context", "")}
Participant address: {participant_address}
Submission payload JSON: {json.dumps(submission_payload, sort_keys=True)}
Submission evidence type: {evidence_type}
Submission evidence URL: {evidence_url}
Submission evidence text: {evidence_text}

Return JSON with this exact schema:
{{
  "status": "approved" | "rejected",
  "confidence": 0.0,
  "reason": "short explanation",
  "summary": "normalized one-line summary"
}}

Reject the submission whenever the evidence is ambiguous, low quality, inconsistent, or insufficient to verify confidently.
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

            review_prompt = f"""
You are a validator checking whether a leader's Questfire verification result is acceptable.

Quest objective: {quest_spec.get("objective", "")}
Acceptance criteria: {json.dumps(quest_spec.get("acceptance_criteria", []), sort_keys=True)}
Submission payload JSON: {json.dumps(submission_payload, sort_keys=True)}
Proposed result: {json.dumps(leader_data, sort_keys=True)}

Answer with JSON:
{{
  "accept": true | false
}}

Accept if the proposed result is reasonable for the evidence and the criteria.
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
