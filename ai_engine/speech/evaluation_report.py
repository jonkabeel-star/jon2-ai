"""Build a reproducible summary from blinded Jon2 Voice listening results.

This tool does not synthesize or inspect audio. It only validates recorded
metadata/scores and computes transparent summary statistics.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import mean
import math


SCORE_FIELDS = (
    "pronunciation", "naturalness", "prosody",
    "intelligibility", "stability", "pacing",
)


def build_report(prompt_bank: dict, evaluation: dict) -> dict:
    prompts = prompt_bank.get("prompts")
    if not isinstance(prompts, list) or not prompts:
        raise ValueError("Prompt bank must contain a non-empty prompts list.")
    prompt_by_id = {}
    for prompt in prompts:
        if not isinstance(prompt, dict) or not isinstance(prompt.get("id"), str):
            raise ValueError("Every prompt needs a string id.")
        if prompt["id"] in prompt_by_id:
            raise ValueError(f"Duplicate prompt id: {prompt['id']}")
        prompt_by_id[prompt["id"]] = prompt

    results = evaluation.get("results")
    if not isinstance(results, list):
        raise ValueError("Evaluation results must contain a results list.")
    seen = set()
    grouped = {}
    successful = failed = played = 0
    all_rtf = []

    for result in results:
        if not isinstance(result, dict):
            raise ValueError("Each result must be an object.")
        prompt_id = result.get("prompt_id")
        if prompt_id not in prompt_by_id:
            raise ValueError(f"Unknown prompt_id: {prompt_id!r}")
        if prompt_id in seen:
            raise ValueError(f"Duplicate result for prompt_id: {prompt_id}")
        seen.add(prompt_id)
        locale = prompt_by_id[prompt_id].get("locale", "unknown")
        group = grouped.setdefault(locale, {
            "attempted": 0, "successful": 0, "failed": 0,
            "playback_successful": 0, "scores": {field: [] for field in SCORE_FIELDS},
            "real_time_factors": [],
        })
        group["attempted"] += 1
        generated = result.get("generation_success")
        if generated is True:
            successful += 1
            group["successful"] += 1
        elif generated is False:
            failed += 1
            group["failed"] += 1
        else:
            raise ValueError(f"{prompt_id}: generation_success must be true or false.")

        playback = result.get("playback_success")
        if not isinstance(playback, bool):
            raise ValueError(f"{prompt_id}: playback_success must be true or false.")
        if playback and generated is not True:
            raise ValueError(f"{prompt_id}: playback cannot succeed when generation failed.")
        if playback:
            played += 1
            group["playback_successful"] += 1

        scores = result.get("scores_1_to_5")
        if scores is None:
            scores = {}
        if not isinstance(scores, dict):
            raise ValueError(f"{prompt_id}: scores_1_to_5 must be an object.")
        for field in SCORE_FIELDS:
            score = scores.get(field)
            if score is not None:
                if (
                    isinstance(score, bool)
                    or not isinstance(score, (int, float))
                    or not math.isfinite(score)
                    or not 1 <= score <= 5
                ):
                    raise ValueError(f"{prompt_id}: {field} must be a finite number between 1 and 5.")
                group["scores"][field].append(float(score))

        generation_seconds = result.get("generation_seconds")
        duration_seconds = result.get("audio_duration_seconds")
        if (generation_seconds is None) != (duration_seconds is None):
            raise ValueError(f"{prompt_id}: provide both timing values or neither.")
        if generation_seconds is not None:
            for field, value in (
                ("generation_seconds", generation_seconds),
                ("audio_duration_seconds", duration_seconds),
            ):
                if (
                    isinstance(value, bool)
                    or not isinstance(value, (int, float))
                    or not math.isfinite(value)
                ):
                    raise ValueError(f"{prompt_id}: {field} must be a finite number.")
            if generation_seconds < 0 or duration_seconds <= 0:
                raise ValueError(f"{prompt_id}: invalid timing values.")
            rtf = round(generation_seconds / duration_seconds, 4)
            group["real_time_factors"].append(rtf)
            all_rtf.append(rtf)

    report_groups = {}
    for locale, group in grouped.items():
        report_groups[locale] = {
            "attempted": group["attempted"],
            "successful": group["successful"],
            "failed": group["failed"],
            "playback_successful": group["playback_successful"],
            "mean_scores_1_to_5": {
                field: round(mean(values), 3) if values else None
                for field, values in group["scores"].items()
            },
            "mean_real_time_factor": (
                round(mean(group["real_time_factors"]), 4)
                if group["real_time_factors"] else None
            ),
        }

    return {
        "status": "REPORT_ONLY_NOT_A_RELEASE_APPROVAL",
        "evaluation_id": evaluation.get("evaluation_id", "UNSPECIFIED"),
        "prompt_bank_id": prompt_bank.get("dataset_id", "UNSPECIFIED"),
        "prompt_count": len(prompt_by_id),
        "attempted_count": len(results),
        "not_attempted_count": len(prompt_by_id) - len(results),
        "successful_count": successful,
        "failed_count": failed,
        "playback_successful_count": played,
        "mean_real_time_factor": round(mean(all_rtf), 4) if all_rtf else None,
        "by_locale": report_groups,
        "limitations": [
            "Scores are listener-entered and are not independently verified.",
            "Missing prompts are not treated as successful.",
            "This report does not establish dataset rights or consent.",
            "This report does not authorize training, model replacement, or release.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prompts", required=True, type=Path)
    parser.add_argument("--results", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    prompt_bank = json.loads(args.prompts.read_text(encoding="utf-8"))
    evaluation = json.loads(args.results.read_text(encoding="utf-8"))
    report = build_report(prompt_bank, evaluation)
    rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(rendered, encoding="utf-8")
    else:
        print(rendered, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
