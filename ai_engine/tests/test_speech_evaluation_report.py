"""Unit tests for the text-only Jon2 Voice evaluation report."""
import sys
import unittest
from pathlib import Path

SPEECH_DIR = Path(__file__).resolve().parents[1] / "speech"
sys.path.insert(0, str(SPEECH_DIR))

from evaluation_report import build_report


PROMPTS = {
    "dataset_id": "test-prompts",
    "prompts": [
        {"id": "msa-001", "locale": "ar-MSA", "text": "مرحبًا"},
        {"id": "eg-001", "locale": "ar-EG", "text": "أهلًا"},
    ],
}


def result(prompt_id, success=True):
    return {
        "prompt_id": prompt_id,
        "generation_success": success,
        "playback_success": success,
        "generation_seconds": 2.0 if success else None,
        "audio_duration_seconds": 4.0 if success else None,
        "scores_1_to_5": {
            "pronunciation": 4,
            "naturalness": 3,
            "prosody": 4,
            "intelligibility": 5,
            "stability": 4,
            "pacing": 3,
        } if success else {},
    }


class EvaluationReportTests(unittest.TestCase):
    def test_separates_dialects_and_counts_missing_prompts(self):
        report = build_report(PROMPTS, {
            "evaluation_id": "run-test",
            "results": [result("msa-001"), result("eg-001", False)],
        })
        self.assertEqual(report["attempted_count"], 2)
        self.assertEqual(report["not_attempted_count"], 0)
        self.assertEqual(report["by_locale"]["ar-MSA"]["successful"], 1)
        self.assertEqual(report["by_locale"]["ar-EG"]["failed"], 1)
        self.assertEqual(report["mean_real_time_factor"], 0.5)
        self.assertEqual(report["status"], "REPORT_ONLY_NOT_A_RELEASE_APPROVAL")

    def test_missing_prompt_is_not_counted_as_success(self):
        report = build_report(PROMPTS, {"results": [result("msa-001")]})
        self.assertEqual(report["not_attempted_count"], 1)
        self.assertEqual(report["successful_count"], 1)

    def test_duplicate_result_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Duplicate result"):
            build_report(PROMPTS, {"results": [result("msa-001"), result("msa-001")]})

    def test_unknown_prompt_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Unknown prompt"):
            build_report(PROMPTS, {"results": [result("bad-id")]})

    def test_out_of_range_score_is_rejected(self):
        bad = result("msa-001")
        bad["scores_1_to_5"]["naturalness"] = 6
        with self.assertRaisesRegex(ValueError, "between 1 and 5"):
            build_report(PROMPTS, {"results": [bad]})

    def test_empty_results_produce_no_false_quality_score(self):
        report = build_report(PROMPTS, {"results": []})
        self.assertEqual(report["not_attempted_count"], 2)
        self.assertIsNone(report["mean_real_time_factor"])
        self.assertEqual(report["successful_count"], 0)

    def test_rejects_non_boolean_playback_status(self):
        bad = result("msa-001")
        bad["playback_success"] = None
        with self.assertRaisesRegex(ValueError, "playback_success"):
            build_report(PROMPTS, {"results": [bad]})

    def test_rejects_playback_success_after_generation_failure(self):
        bad = result("msa-001", False)
        bad["playback_success"] = True
        with self.assertRaisesRegex(ValueError, "playback cannot succeed"):
            build_report(PROMPTS, {"results": [bad]})

    def test_rejects_non_finite_scores(self):
        bad = result("msa-001")
        bad["scores_1_to_5"]["naturalness"] = float("nan")
        with self.assertRaisesRegex(ValueError, "finite number"):
            build_report(PROMPTS, {"results": [bad]})

    def test_rejects_incomplete_timing_pair(self):
        bad = result("msa-001")
        bad["audio_duration_seconds"] = None
        with self.assertRaisesRegex(ValueError, "both timing values"):
            build_report(PROMPTS, {"results": [bad]})

    def test_rejects_non_finite_timing(self):
        bad = result("msa-001")
        bad["generation_seconds"] = float("inf")
        with self.assertRaisesRegex(ValueError, "finite number"):
            build_report(PROMPTS, {"results": [bad]})


if __name__ == "__main__":
    unittest.main()
