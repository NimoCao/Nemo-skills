#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import os
import re
import shutil
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo


SAMPLE_PLAN = {
    "sample_selection": {
        "strategy": "seeded_random_per_run",
        "record": "Write sample_seed, selected IDs, file paths, and exclusions into the run folder before upload.",
        "smoke_default": "Randomly select 1 CV PDF; prefer excluding 001 when other files exist.",
        "batch_default": "Randomly select distinct files from available catalog/PDF rows; do not use first-N ordering by default.",
        "isolation": "Clear chat/start SOrange once per test topic, not once per uploaded file. Sequential and batch uploads reuse the same app session within the topic.",
    },
    "upload_scale_modes": {
        "single_1_smoke": "Randomly select 1 CV PDF once. Prefer excluding 001 when possible. No accuracy score.",
        "single_file_10_distinct": "Randomly select 10 different CV PDFs, layer-balanced when possible, and upload exactly one file at a time in one app session.",
        "duplicate_same_file_10": "Optional dedup/idempotency test: randomly select 1 CV PDF, then upload that same file ten times in one app session. Exclude from parsing accuracy metrics.",
        "batch_100": "Randomly select 100 distinct available CV PDFs and upload at once; record exact IDs in the run folder.",
        "batch_1000": "Randomly select up to 1000 distinct available CV PDFs when feasible; record exact IDs in the run folder.",
    },
    "candidate_management_basic_topics": [
        {
            "topic_id": 1,
            "name": "烟测上传1份",
            "samples": 1,
            "dependency": "none",
            "purpose": "Verify resume upload route, parser, and candidate write path.",
        },
        {
            "topic_id": 2,
            "name": "删除1份",
            "samples": 1,
            "dependency": "topic_1_created_record",
            "purpose": "Verify single candidate deletion and absence after delete.",
        },
        {
            "topic_id": 3,
            "name": "逐步上传10份",
            "samples": 10,
            "dependency": "none",
            "purpose": "Upload 10 distinct CVs one by one in one app session and compute per-record accuracy.",
        },
        {
            "topic_id": 4,
            "name": "批量上传10份",
            "samples": 10,
            "dependency": "none",
            "purpose": "Upload 10 distinct CVs in one batch and compute per-record accuracy.",
        },
        {
            "topic_id": 5,
            "name": "批量编辑20份",
            "samples": 20,
            "dependency": "topic_3_plus_topic_4_records",
            "purpose": "Verify batch edit on the 20 records created by sequential and batch upload topics.",
        },
        {
            "topic_id": 6,
            "name": "批量删除20份",
            "samples": 20,
            "dependency": "topic_5_target_records",
            "purpose": "Verify batch delete and clean up the 20 records created by upload topics.",
        },
    ],
    "single_cv": {
        "standard": ["001", "122", "222", "242"],
        "missing": ["442", "467", "503", "541"],
        "messy": ["542", "566", "604", "641"],
        "colloquial": ["642", "668", "705", "741"],
        "mixed_language_noise": ["742", "765", "806", "841"],
        "inconsistent_redundant": ["842", "866", "905", "941"],
        "jd_match": ["942", "952", "1062", "1072"],
    },
    "batch_cv": {
        "standard": ["010", "050", "100", "130", "170", "210", "101", "234", "249", "314"],
        "missing": ["450", "461", "472", "483", "494", "505", "516", "527", "536", "540"],
        "messy": ["550", "561", "572", "583", "594", "605", "616", "627", "636", "640"],
        "colloquial": ["650", "661", "672", "683", "694", "704", "716", "727", "736", "740"],
        "mixed_language_noise": ["750", "761", "772", "783", "794", "805", "816", "827", "836", "840"],
        "inconsistent_redundant": ["850", "861", "872", "883", "894", "904", "916", "927", "936", "940"],
        "jd_match": ["943", "973", "985", "1015", "1024", "1055", "1064", "1095", "1104", "1135"],
    },
    "jd_upload": "Randomly select 16 available JD source IDs per run, mixing formats when possible; record exact IDs in the run folder.",
    "jd_match": {
        "093": {"positives": list(map(str, range(942, 952))), "distractors": list(map(str, range(952, 962)))},
        "006": {"positives": list(map(str, range(962, 972))), "distractors": list(map(str, range(972, 982)))},
        "014": {"positives": list(map(str, range(982, 992))), "distractors": list(map(str, range(992, 1002)))},
        "019": {"positives": list(map(str, range(1002, 1012))), "distractors": list(map(str, range(1012, 1022)))},
        "071": {"positives": list(map(str, range(1022, 1032))), "distractors": list(map(str, range(1032, 1042)))},
        "035": {"positives": list(map(str, range(1042, 1052))), "distractors": list(map(str, range(1052, 1062)))},
        "054": {"positives": list(map(str, range(1062, 1072))), "distractors": list(map(str, range(1072, 1082)))},
        "106": {"positives": list(map(str, range(1082, 1092))), "distractors": list(map(str, range(1092, 1102)))},
        "103": {"positives": list(map(str, range(1102, 1112))), "distractors": list(map(str, range(1112, 1122)))},
        "102": {"positives": list(map(str, range(1122, 1132))), "distractors": list(map(str, range(1132, 1142)))},
    },
    "stability_cv": "Randomly select 10 CV IDs for the run, then rerun that fixed selected set 3 times.",
    "stability_jd": "Randomly select 4 JD IDs for the run, then rerun that fixed selected set 3 times.",
}

P0_SUBABILITIES = {
    "AGENT-001": ["JD 上传、批量处理与解析", "客户需求澄清与补全", "目标人才画像生成"],
    "AGENT-002": ["简历上传、批量处理与解析"],
    "AGENT-003": ["能力匹配", "人才报告自动生成"],
}

FIELD_COVERAGE_FIELDS = [
    "name",
    "phone",
    "email",
    "base_location",
    "expected_base_location",
    "current_salary_text",
    "expected_salary_text",
    "work_years",
    "source",
    "primary_industry_level1",
    "primary_industry_level2",
    "primary_industry_level3",
    "primary_position",
    "highest_education",
    "graduated_school",
    "major_name",
    "education_experiences",
    "work_experiences",
    "project_experiences",
    "resume_text",
    "self_evaluation",
]


def read_csv_robust(path: Path) -> list[dict[str, str]]:
    text = path.read_text(encoding="utf-8-sig", errors="replace").replace("\x00", "")
    return list(csv.DictReader(io.StringIO(text)))


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def nonempty(value) -> bool:
    return value not in (None, "", [], {})


def ratio(num: float, den: float) -> float:
    return round(num / den, 4) if den else 0.0


def ndcg_at_k(ranked_ids: list[str], relevance: dict[str, int], k: int = 10) -> float:
    gains = [relevance.get(candidate_id, 0) for candidate_id in ranked_ids[:k]]
    dcg = sum((2 ** rel - 1) / math.log2(index + 2) for index, rel in enumerate(gains))
    ideal = sorted(relevance.values(), reverse=True)[:k]
    idcg = sum((2 ** rel - 1) / math.log2(index + 2) for index, rel in enumerate(ideal))
    return ratio(dcg, idcg)


def read_text_optional(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""


def looks_like_sorange_root(path: Path) -> bool:
    return (
        (path / "apps" / "desktop").exists()
        and (path / "agent-resources").exists()
    )


def find_sorange_root() -> Path | None:
    env_value = os.environ.get("SORANGE_ROOT")
    if env_value:
        return Path(env_value).expanduser().resolve()

    roots = [
        Path.cwd(),
        *Path.cwd().parents,
        Path.home() / "Desktop",
    ]
    seen: set[str] = set()
    for root in roots:
        if not root.exists():
            continue
        key = str(root.resolve())
        if key in seen:
            continue
        seen.add(key)
        if looks_like_sorange_root(root):
            return root.resolve()
        try:
            for app_path in root.rglob("SOrange.app"):
                if app_path.match("*/apps/desktop/release/SOrange.app"):
                    candidate = app_path.parents[3]
                    if looks_like_sorange_root(candidate):
                        return candidate.resolve()
        except (OSError, PermissionError):
            continue
    return None


def candidate_resume_skill_paths(workbench_dir: Path, sorange_root: Path | None) -> list[Path]:
    paths: list[Path] = []
    if sorange_root:
        paths.append(sorange_root / "agent-resources" / "shared-skills" / "candidate-resume-import" / "SKILL.md")
    for parent in [workbench_dir, *workbench_dir.parents]:
        if parent.name == "headhunter_delivery_workbench":
            paths.append(parent / "skills" / "candidate-resume-import" / "SKILL.md")
        if parent.name == "agent-resources":
            paths.append(parent / "shared-skills" / "candidate-resume-import" / "SKILL.md")
    unique = []
    seen = set()
    for path in paths:
        key = str(path)
        if key not in seen:
            unique.append(path)
            seen.add(key)
    return unique


def inspect_candidate_resume_import(workbench_dir: Path, sorange_root: Path | None, shell_source: str, form_source: str, infer_specs: dict) -> dict:
    has_resume_parse_infer = any(re.search(r"(resume|candidate).*(parse|import)|parse.*(resume|candidate)", name, re.I) for name in infer_specs)
    ui_selects_skill = "candidate-resume-import" in shell_source
    candidate_form_is_manual = "candidateDraftPayload" in form_source and "previewInfer" not in form_source
    skill_paths = candidate_resume_skill_paths(workbench_dir, sorange_root)
    existing_skill_paths = [path for path in skill_paths if path.exists()]
    skill_source = "\n".join(read_text_optional(path) for path in existing_skill_paths)
    has_file_parse_tools = "WorkspaceParsePdf" in skill_source and ("WorkspaceExtractText" in skill_source or "WorkspaceReadFile" in skill_source)
    has_record_write_tool = "sorange_ui_call_api" in skill_source
    prefers_bulk_create = "bulk_create_records" in skill_source

    if has_resume_parse_infer and ui_selects_skill and existing_skill_paths:
        surface = "backend_infer_and_online_skill"
        summary = "同时存在 backend 简历解析 infer 和 candidate-resume-import 在线 skill 路由。"
    elif has_resume_parse_infer:
        surface = "backend_infer"
        summary = "存在 backend 简历解析 infer。"
    elif ui_selects_skill and existing_skill_paths and has_file_parse_tools and has_record_write_tool:
        surface = "online_skill"
        summary = "UI 可选择 candidate-resume-import，且 shared skill 具备文件解析和 workbench 写入工具链。"
    elif ui_selects_skill:
        surface = "online_skill_entry_only"
        summary = "UI 可选择 candidate-resume-import，但本轮未完整确认 shared skill 文件或写入工具链。"
    elif candidate_form_is_manual:
        surface = "manual_form"
        summary = "仅确认候选人手工创建/编辑表单，未确认简历解析链路。"
    else:
        surface = "not_detected"
        summary = "未确认 AGENT-002 简历解析/导入产品路径。"

    return {
        "surface": surface,
        "summary": summary,
        "has_resume_parse_infer": has_resume_parse_infer,
        "ui_selects_candidate_resume_import": ui_selects_skill,
        "has_candidate_resume_import_skill_file": bool(existing_skill_paths),
        "candidate_resume_import_skill_paths": [str(path) for path in existing_skill_paths],
        "has_file_parse_tools": has_file_parse_tools,
        "has_record_write_tool": has_record_write_tool,
        "prefers_bulk_create_records": prefers_bulk_create,
        "candidate_form_is_manual": candidate_form_is_manual,
    }


def inspect_workbench(workbench_dir: Path, sorange_root: Path | None = None) -> dict:
    entities_path = workbench_dir / "data" / "entities.json"
    api_path = workbench_dir / "compiled" / "api.json"
    shell_path = workbench_dir / "native_workbench" / "WorkbenchShell.tsx"
    candidate_form_path = workbench_dir / "native_workbench" / "components" / "CandidateFormPage.tsx"

    entities = load_json(entities_path) if entities_path.exists() else {}
    api = load_json(api_path) if api_path.exists() else {}
    backend_dsl = api.get("backend_dsl") or api
    infer_specs = backend_dsl.get("infer_specs") or {}
    shell_source = read_text_optional(shell_path)
    form_source = read_text_optional(candidate_form_path)
    candidates = entities.get("candidates") or []
    candidate_resume_import = inspect_candidate_resume_import(workbench_dir, sorange_root, shell_source, form_source, infer_specs)

    coverage = {}
    for field in FIELD_COVERAGE_FIELDS:
        hit = sum(1 for candidate in candidates if nonempty(candidate.get(field)))
        coverage[field] = {"present": hit, "total": len(candidates), "coverage": ratio(hit, len(candidates))}
    total_slots = len(FIELD_COVERAGE_FIELDS) * len(candidates)
    total_hits = sum(item["present"] for item in coverage.values())

    return {
        "workbench_dir": str(workbench_dir),
        "entity_counts": {key: len(value) if isinstance(value, list) else None for key, value in entities.items()},
        "infer_specs": sorted(infer_specs.keys()),
        "has_parse_company_jd": "parse_company_jd" in infer_specs,
        "has_rank_candidates_for_jd": "rank_candidates_for_jd" in infer_specs,
        "has_resume_parse_infer": candidate_resume_import["has_resume_parse_infer"],
        "has_candidate_resume_import_skill": candidate_resume_import["ui_selects_candidate_resume_import"],
        "has_candidate_resume_import_skill_file": candidate_resume_import["has_candidate_resume_import_skill_file"],
        "candidate_form_is_manual": candidate_resume_import["candidate_form_is_manual"],
        "candidate_resume_import": candidate_resume_import,
        "disabled_modules": {
            "talent_sourcing": "人才扩池（待开发）" in shell_source,
            "jd_mining": "岗位挖掘（待开发）" in shell_source,
            "content_acquisition": "内容获客（待开发）" in shell_source,
        },
        "candidate_field_coverage": coverage,
        "candidate_field_coverage_micro": ratio(total_hits, total_slots),
        "sample_candidates": [
            {
                "id": candidate.get("id"),
                "name": candidate.get("name"),
                "industry": " / ".join(str(candidate.get(k) or "") for k in ["primary_industry_level1", "primary_industry_level2", "primary_industry_level3"]).strip(" /"),
                "source": candidate.get("source"),
                "base_location": candidate.get("base_location"),
                "resume_completeness_score": candidate.get("resume_completeness_score"),
                "resume_completeness_level": candidate.get("resume_completeness_level"),
            }
            for candidate in candidates[:10]
        ],
    }


def dataset_stats(evaluation_root: Path, dataset_scope: str = "all") -> dict:
    scope = dataset_scope.lower()
    include_cv = scope in {"all", "cv", "matching"}
    include_jd = scope in {"all", "jd", "matching"}

    cv_rows = read_csv_robust(evaluation_root / "panel_cv" / "人才简历总目录.csv") if include_cv else []
    jd_rows = read_csv_robust(evaluation_root / "jd_panel" / "总目录.csv") if include_jd else []
    cv_types = Counter(row.get("评测集类型", "") for row in cv_rows)
    strategies = Counter(row.get("问题策略", "") for row in cv_rows if row.get("问题策略"))
    jd_with_answers = [row for row in jd_rows if row.get("标准答案人才ID")]
    match_jds = SAMPLE_PLAN["jd_match"] if scope in {"all", "matching"} else {}
    match_candidate_ids = sorted({candidate_id for item in match_jds.values() for candidate_id in item["positives"] + item["distractors"]}, key=int)
    return {
        "dataset_scope": scope,
        "cv_total": len(cv_rows) if include_cv else None,
        "jd_total": len(jd_rows) if include_jd else None,
        "cv_types": dict(cv_types),
        "problem_strategies": dict(strategies),
        "jd_with_answer_count": len(jd_with_answers) if include_jd else None,
        "jd_match_project_count": len(match_jds) if scope in {"all", "matching"} else None,
        "jd_match_pair_count": len(match_candidate_ids) if scope in {"all", "matching"} else None,
        "single_cv_case_count": sum(len(v) for v in SAMPLE_PLAN["single_cv"].values()) if include_cv else None,
        "batch_cv_case_count": sum(len(v) for v in SAMPLE_PLAN["batch_cv"].values()) if include_cv else None,
        "jd_upload_case_count": 16 if include_jd else None,
        "stability_cv_case_count": 10 if include_cv else None,
        "stability_jd_case_count": 4 if include_jd else None,
        "candidate_management_basic_topic_count": len(SAMPLE_PLAN["candidate_management_basic_topics"]),
        "upload_scale_modes": {
            "single_1_smoke": 1,
            "single_file_10_distinct": 10,
            "duplicate_same_file_10": 10,
            "batch_100": 100,
            "batch_1000": 1000,
        },
    }


def score_agent_002(workbench: dict) -> tuple[float, str]:
    route = workbench.get("candidate_resume_import") or {}
    surface = route.get("surface")
    if surface == "backend_infer_and_online_skill":
        return 2.5, "同时确认 backend 简历解析 infer 和 `candidate-resume-import` 在线 skill 路由；本轮未真实上传 Evaluation 简历并计算字段 F1，因此仍只给未实测的能力路径分。"
    if surface == "backend_infer":
        return 2.0, "确认 backend 简历解析 infer 存在；本轮未真实上传 Evaluation 简历并计算字段 F1，因此只给未实测的能力路径分。"
    if surface == "online_skill":
        return 2.0, "确认 `candidate-resume-import` 在线 skill 路由：UI 可选择该 skill，shared skill 具备文件解析和 workbench 记录写入工具链；当前 backend infer 未暴露简历解析，本轮未真实上传 Evaluation PDF，因此只按可测产品路径存在计分。"
    if surface == "online_skill_entry_only":
        return 1.5, "看到 `candidate-resume-import`/简历创编入口，但未完整确认 shared skill 文件或写入工具链；需要烟测证明候选人记录创建。"
    if surface == "manual_form":
        return 1.0, "仅确认候选人手工创建/编辑表单，未确认可用的简历解析或批量导入链路。"
    return 0.5, "未确认 AGENT-002 简历解析/导入产品路径。"


def score_product(workbench: dict) -> dict:
    agent_002_score, agent_002_reason = score_agent_002(workbench)
    scores = {
        "AGENT-001": {
            "name": "岗位需求理解",
            "score_0_5": 2.0 if workbench["has_parse_company_jd"] else 0.5,
            "reason": "有岗位管理和 parse_company_jd 推理契约，但本轮未能通过真实 UI/API 跑 100 JD 准召率，也未看到澄清/画像闭环。",
            "weight": 25.0,
        },
        "AGENT-002": {
            "name": "人才信息管理",
            "score_0_5": agent_002_score,
            "reason": agent_002_reason,
            "weight": 30.0,
        },
        "AGENT-003": {
            "name": "人才岗位匹配",
            "score_0_5": 2.0 if workbench["has_rank_candidates_for_jd"] else 0.5,
            "reason": "有人才匹配页面和 rank_candidates_for_jd 契约；当前 seed 无 JD/匹配任务，本轮未测得 Top10/证据指标。",
            "weight": 30.0,
        },
        "AGENT-004": {
            "name": "人才沟通策略",
            "score_0_5": 0.5,
            "reason": "未看到独立建联角度、话术、雷区、多轮推进或意向判断入口，只能按未实装/通用聊天原型计。",
            "weight": 7.5,
        },
        "AGENT-005": {
            "name": "人才扩池策略",
            "score_0_5": 0.5,
            "reason": "左侧人才扩池为待开发禁用；rank prompt 内有 sourcing strategy 字段，但未形成可操作扩池模块。",
            "weight": 7.5,
        },
    }
    total = 0.0
    for item in scores.values():
        item["weighted_points"] = round(item["score_0_5"] / 5 * item["weight"], 2)
        total += item["weighted_points"]
    return {"capabilities": scores, "total_100": round(total, 1), "total_5": round(total / 20, 2)}


def copy_latest_screenshot(output_dir: Path) -> str:
    candidates = [
        output_dir / "sorange-after-create-click3.png",
        output_dir / "sorange-after-create-click2.png",
        output_dir / "sorange-after-create-click.png",
        output_dir / "sorange-screen.png",
        Path("sorange-after-create-click3.png"),
        Path("sorange-after-create-click2.png"),
        Path("sorange-after-create-click.png"),
        Path("sorange-screen.png"),
    ]
    for src in candidates:
        if src.exists():
            dst = output_dir / "sorange_ui_observation.png"
            shutil.copy2(src, dst)
            return str(dst)
    return ""


def safe_record_description(value: str) -> str:
    value = re.sub(r"[\\/:*?\"<>|]+", "_", value.strip())
    value = re.sub(r"\s+", "_", value)
    return value or "静态复评"


def default_output_dir(description: str) -> Path:
    stamp = datetime.now(ZoneInfo("Asia/Shanghai")).strftime("%Y%m%d_%H%M%S")
    return Path("测试结果") / f"{stamp}_{safe_record_description(description)}"


def table(rows: list[list[object]]) -> str:
    if not rows:
        return ""
    header = "| " + " | ".join(map(str, rows[0])) + " |"
    sep = "| " + " | ".join(["---"] * len(rows[0])) + " |"
    body = ["| " + " | ".join(map(str, row)) + " |" for row in rows[1:]]
    return "\n".join([header, sep, *body])


def fmt_loaded(value) -> object:
    return "未按本轮 scope 加载" if value is None else value


def write_report(metrics: dict, output_path: Path) -> None:
    generated_at = metrics["generated_at"]
    ds = metrics["dataset"]
    wb = metrics["workbench"]
    score = metrics["score"]
    screenshot = metrics.get("screenshot_path") or ""
    resume_route = wb.get("candidate_resume_import") or {}
    product_app_path = metrics.get("product_app_path", "")

    capability_rows = [["能力", "分数", "加权分", "本轮结论"]]
    for cap_id, item in score["capabilities"].items():
        capability_rows.append([
            f"{cap_id} {item['name']}",
            f"{item['score_0_5']}/5",
            item["weighted_points"],
            item["reason"],
        ])

    coverage_rows = [["字段", "覆盖"]]
    for field, item in wb["candidate_field_coverage"].items():
        coverage_rows.append([field, f"{item['present']}/{item['total']} ({item['coverage']:.0%})"])

    metrics_path = output_path.parent / "sorange_eval_metrics.json"
    script_path = Path(__file__)
    p0_score_rows = [
        ["能力 ID", "子能力", "实跑样本数", "核心指标", "0-5 分", "扣分原因", "证据路径"],
        *[
            [
                cap_id,
                subability,
                0,
                "静态/基础检查；未跑产品样本",
                "未评分",
                "需要真实 UI/API 产品输出、字段打分和时间指标",
                metrics_path,
            ]
            for cap_id, subabilities in P0_SUBABILITIES.items()
            for subability in subabilities
        ],
    ]
    topic_rows = [
        ["议题", "功能点", "样本数", "操作路径", "成功数", "失败数", "核心指标", "主要问题", "证据路径", "结论"],
        [
            "static_ui_workbench_check",
            "观察打包 App UI、workbench 配置、seed 数据和可见能力入口",
            0,
            "读取当前 App/workbench；复制最近截图；检查能力路由",
            1,
            0,
            f"candidate-resume-import={resume_route.get('summary', '未检查')}; candidates={wb['entity_counts'].get('candidates', 0)}; jobs={wb['entity_counts'].get('company_jds', 0)}",
            "没有真实上传 PDF；不能计算准召、吞吐或 95% 结论",
            metrics_path,
            "静态检查完成，只能作为真实跑测前置证据",
        ],
        [
            "dataset_readiness_check",
            "检查 Evaluation panel 准备度",
            0,
            "读取 panel 目录统计，不打开无关样本正文",
            1,
            0,
            f"JD={fmt_loaded(ds['jd_total'])}; CV={fmt_loaded(ds['cv_total'])}; matching_pairs={fmt_loaded(ds['jd_match_pair_count'])}",
            "数据集准备度不能替代产品输出",
            metrics_path,
            "可用于后续抽样计划",
        ],
    ]
    repro_rows = [
        ["议题", "sample_seed", "case IDs", "执行入口/关键参数", "评分证据"],
        [
            "static_ui_workbench_check",
            "不适用；未抽样",
            "无",
            f"python3 {script_path} --evaluation-root {metrics.get('evaluation_root', 'panel')} --dataset-scope {ds.get('dataset_scope', 'all')}",
            metrics_path,
        ],
    ]
    issue_rows = [
        ["问题ID", "议题", "case ID / PDF", "字段或功能点", "标准/预期", "实际", "问题", "复现方式", "证据"],
        [
            "S001",
            "static_ui_workbench_check",
            "不适用",
            "真实产品输出",
            "上传真实 JD/CV，产生实体写入、字段打分和时间指标",
            "本脚本只完成静态/基础检查",
            "不能用静态检查宣称准召、Top10 或 95%+ 质量",
            f"运行 `{script_path}` 并查看 `{metrics_path}`",
            metrics_path,
        ],
        [
            "S002",
            "static_ui_workbench_check",
            "不适用",
            "AGENT-002 产品路径",
            "后端简历推理接口或在线 skill 路径可实跑并写库",
            resume_route.get("summary", "未检查"),
            "静态存在只能证明路径可测，不能证明解析质量",
            "后续按真实 UI/API 跑测上传 panel CV 并打分",
            metrics_path,
        ],
        [
            "S003",
            "static_ui_workbench_check",
            "不适用",
            "P1 业务闭环",
            "AGENT-004/005 有可测入口和业务结果",
            "当前没有可用业务闭环入口",
            "只能按待开发/功能存在分处理",
            f"运行 `{script_path}` 并查看 UI/workbench 检查结果",
            metrics_path,
        ],
    ]

    report = f"""# SOrange 猎头 Agent 产品评测报告

评测时间：{generated_at}
记录目录：`{output_path.parent}`
指标 JSON：`{metrics_path}`

## 1. 整体结论

本轮基于当前正在运行的 SOrange 打包 App 做了 UI 观察，并对当前猎头 workbench 的配置、seed 数据和本地 Evaluation 标准集做了可复现检查。AGENT-002 不只按 backend infer 判断：本轮会把 `candidate-resume-import` 在线 skill 作为简历导入产品路径纳入静态检查。由于当前外部 HTTP 端口未暴露完整 `/api` 工作台接口，且 Electron 窗口无法通过系统自动化稳定触发“简历创编”按钮，本轮没有把 Evaluation 的 PDF 简历真实上传进产品；以下评分是“当前可验证产品能力”的保守评分。

当前产品现状：**{score['total_100']}/100（{score['total_5']}/5）**。

主要判断：AGENT-001/003 已有 JD 解析和人才匹配 infer 契约；AGENT-002 当前未暴露 backend 简历解析 infer，但存在 `candidate-resume-import` 在线 skill 路由时应作为可测产品能力计入，真正得分需要真实上传和字段指标；AGENT-004/005 没有可用业务闭环入口。

## 2. 评测维度和核心指标

本章只汇总静态/基础检查指标。准召、召回、F1、Top10 overlap、吞吐和 95%+ 结论均需要真实产品输出；本脚本未上传样本，因此准确率类指标均为“未实跑，不能计算”。

### 能力评分表

{table(p0_score_rows)}

### 静态能力总览

{table(capability_rows)}

### 本轮实际检查

- 产品路径：`{product_app_path}`
- 工作台配置：`{wb['workbench_dir']}`
- 可见 UI：人才管理、岗位管理、人才匹配可见；人才扩池、岗位挖掘、内容获客为待开发/禁用状态。
- AGENT-002 简历导入路径：{resume_route.get('summary', '未检查')}
- 当前 seed 数据：候选人 {wb['entity_counts'].get('candidates', 0)} 条，岗位 {wb['entity_counts'].get('company_jds', 0)} 条，匹配任务 {wb['entity_counts'].get('recommendation_tasks', 0)} 条。
- 截图证据：`{screenshot}`

### 数据集准备度

- 数据集 scope：{ds.get('dataset_scope', 'all')}
- JD 总数：{fmt_loaded(ds['jd_total'])}
- 简历总数：{fmt_loaded(ds['cv_total'])}
- 问题简历：{fmt_loaded(ds['cv_types'].get('问题简历评测集', 0) if ds['cv_total'] is not None else None)}
- JD 匹配项目：{fmt_loaded(ds['jd_match_project_count'])}
- JD 匹配候选 pair：{fmt_loaded(ds['jd_match_pair_count'])}
- 单次简历上传计划：{fmt_loaded(ds['single_cv_case_count'])}
- 批量简历上传计划：{fmt_loaded(ds['batch_cv_case_count'])}
- JD 上传计划：{fmt_loaded(ds['jd_upload_case_count'])}

### 当前 seed 候选人字段覆盖

候选人字段 micro coverage：**{wb['candidate_field_coverage_micro']:.1%}**。这个数只说明当前 seed 数据的字段完整度，不能替代真实上传解析准确率。

{table(coverage_rows)}

## 3. 议题执行情况

{table(topic_rows)}

### 复现锚点

{table(repro_rows)}

### AGENT-002 上传规模计划

| 模式/议题 | 计划样本数 | 用途 |
| --- | ---: | --- |
| 议题1 single_1_smoke | 1 | 路由、解析、写库冒烟；不计算准确率 |
| 议题2 delete_1 | 1 | 删除议题1创建的记录，验证单条删除 |
| single_file_10_distinct | 10 | 10 份不同简历逐个上传，最小单文件上传准确率信号 |
| batch_10 | 10 | 10 份不同简历一次性批量上传，逐一检查准确率 |
| batch_edit_20 | 20 | 批量编辑议题3+4产生的 20 条记录 |
| batch_delete_20 | 20 | 批量删除议题3+4产生的 20 条记录并清理环境 |
| duplicate_same_file_10 | 10 | 同一文件重复上传，仅检查一致性和去重；不计入解析准确率 |
| batch_100 | 100 | 中等批量吞吐、失败恢复和准确率漂移 |
| batch_1000 | 1000 | 大批量稳定性、去重压力和准确率漂移 |

完整跑测先确认评测契约和最终评测表，再按议题编排执行。默认人才管理基础功能方案是：议题1 上传烟测1份；议题2 删除议题1记录；议题3 同一会话内逐个上传10份并逐一检查；议题4 同一会话内批量上传10份并逐一检查；议题5 批量编辑议题3+4产生的20条记录；议题6 批量删除这20条记录并清理环境。`duplicate_same_file_10` 仅作为可选去重专项；所有议题记录 seed/ID/证据路径，最后汇总到同一张评测表。

## 4. 问题明细

### 问题画像

| 问题类型 | 证据 | 影响 | 优先级 |
| --- | --- | --- | --- |
| 静态检查不能替代真实跑测 | 本轮样本数为 0，未产生产品解析输出 | 不能宣称准召、吞吐、95%+ 或 Top10 overlap | P0 |
| AGENT-002 仍需实跑确认 | `{resume_route.get('summary', '未检查')}` | 只能证明路径存在或可测，不能证明字段质量 | P0 |
| P1 能力缺少业务闭环 | 人才扩池、岗位挖掘、内容获客为待开发/禁用状态 | 只能按功能存在或待开发处理 | P1 |

### 静态问题明细

{table(issue_rows)}

### 与规格的差距

- AGENT-001 规格要求 100 JD 上传解析准召率 >=95%，当前只确认 `parse_company_jd` 契约存在，未完成 100 JD 产品跑测。
- AGENT-002 规格要求 5000 份人才资料处理、基础字段/经历/教育/技能准召率 >=95%。`candidate-resume-import` 在线 skill 路由可以作为产品能力跑测，但当前尚未完成 PDF 上传、候选人写入和 gold 字段对比，不足以证明解析质量。
- AGENT-003 规格要求 Top10 与人工短名单重合 >=80%，SOrange v0 benchmark 还要求 Recall@10(A)、Precision@10(A+B)、NDCG@10、证据覆盖和敏感幻觉红线；当前无产品输出排名，未计入。
- AGENT-004/005 当前没有可测业务闭环，应按待开发能力处理。
"""
    output_path.write_text(report, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluation-root", type=Path, default=Path("panel"))
    parser.add_argument("--sorange-root", type=Path)
    parser.add_argument("--dataset-scope", choices=["all", "cv", "jd", "matching", "static"], default="all")
    parser.add_argument("--workbench-dir", type=Path)
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--run-description", default="静态复评")
    args = parser.parse_args()

    output_dir = args.output_dir or default_output_dir(args.run_description)
    output_dir.mkdir(parents=True, exist_ok=True)
    sorange_root = args.sorange_root or find_sorange_root()
    if not sorange_root and not args.workbench_dir:
        raise SystemExit("未能自动定位 SOrange。请设置 SORANGE_ROOT 或传入 --workbench-dir。")
    workbench_dir = args.workbench_dir or sorange_root / "agent-resources" / "example-workspaces" / "headhunter_delivery_workbench" / "app" / "workbench"

    metrics = {
        "generated_at": datetime.now(ZoneInfo("Asia/Shanghai")).strftime("%Y-%m-%d %H:%M:%S %Z"),
        "evaluation_root": str(args.evaluation_root),
        "sorange_root": str(sorange_root) if sorange_root else "",
        "product_app_path": str(sorange_root / "apps" / "desktop" / "release" / "SOrange.app") if sorange_root else "",
        "sample_plan": SAMPLE_PLAN,
        "p0_subabilities": P0_SUBABILITIES,
        "dataset": dataset_stats(args.evaluation_root, args.dataset_scope),
        "workbench": inspect_workbench(workbench_dir, sorange_root),
    }
    metrics["score"] = score_product(metrics["workbench"])
    metrics["screenshot_path"] = copy_latest_screenshot(output_dir)

    metrics_path = output_dir / "sorange_eval_metrics.json"
    report_path = output_dir / "sorange_product_eval_report.md"
    metrics_path.write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")
    write_report(metrics, report_path)
    print(json.dumps({"metrics": str(metrics_path), "report": str(report_path), "score": metrics["score"]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
