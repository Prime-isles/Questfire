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
          "proof_type": "text|photo|video|screenshot",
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
        proof_uri: str,
        proof_text: str,
    ) -> str:
        if quest_id not in self.quests:
            raise gl.vm.UserError("unknown quest")

        quest_spec = json.loads(self.quests[quest_id])

        def leader_fn():
            prompt = f"""
You are validating a Questfire quest submission.

Quest title: {quest_spec.get("title", "")}
Quest objective: {quest_spec.get("objective", "")}
Proof type: {quest_spec.get("proof_type", "")}
Acceptance criteria: {json.dumps(quest_spec.get("acceptance_criteria", []), sort_keys=True)}
Brand context: {quest_spec.get("brand_context", "")}
Participant address: {participant_address}
Submission proof URI: {proof_uri}
Submission proof text: {proof_text}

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
Submission proof URI: {proof_uri}
Submission proof text: {proof_text}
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
                "proof_uri": proof_uri,
                "proof_text": proof_text,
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
