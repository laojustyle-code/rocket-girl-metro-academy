"""验收脚本：输出 assets/ 全部图片、视频、音频数量与体积清单，并核验代码引用零缺失。"""
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"


def list_category(name: str, folder: Path, exts: tuple[str, ...]) -> list[Path]:
    files = sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in exts)
    total_kb = sum(p.stat().st_size for p in files) / 1024
    print(f"\n=== {name} ({len(files)} 个文件，合计 {total_kb:.1f} KB / {total_kb / 1024:.2f} MB) ===")
    for p in files:
        kb = p.stat().st_size / 1024
        extra = ""
        if p.suffix.lower() == ".mp4":
            probe = subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "stream=codec_name,pix_fmt,width,height",
                    "-of",
                    "csv=p=0",
                    str(p),
                ],
                capture_output=True,
                text=True,
            )
            if probe.returncode == 0 and probe.stdout.strip():
                extra = f"  [{probe.stdout.strip()}]"
        print(f"  - {p.relative_to(ROOT).as_posix():<42} {kb:>8.1f} KB{extra}")
    return files


def check_references() -> None:
    print("\n=== 引用完整性检查 ===")
    missing = []

    # 检查 config.js 引用的所有 .webp / .mp4 / .mp3
    cfg_text = (ROOT / "js" / "config.js").read_text(encoding="utf-8")
    for fname in set(re.findall(r"'([a-z0-9_]+\.(?:webp|mp4|mp3))'", cfg_text)):
        if fname.endswith(".webp"):
            p = ASSETS / "img" / fname
        elif fname.endswith(".mp4"):
            p = ASSETS / "video" / fname
        elif fname.startswith("sfx_"):
            p = ASSETS / "audio" / "sfx" / fname
        else:
            p = ASSETS / "audio" / "voice" / fname
        if not p.exists():
            missing.append(f"config.js -> {p.relative_to(ROOT)}")

    # 检查 curriculum-stages.js 引用的所有简报语音与反派键
    cs_path = ROOT / "js" / "curriculum-stages.js"
    if cs_path.exists():
        cs_text_raw = cs_path.read_text(encoding="utf-8")
        for ba in set(re.findall(r"briefAudio:\s*'([^']+)'", cs_text_raw)):
            if not (ASSETS / "audio" / "voice" / ba).exists():
                missing.append(f"curriculum-stages.js -> assets/audio/voice/{ba}")
        for va in set(re.findall(r"villainAsset:\s*'([^']+)'", cs_text_raw)):
            if f"{va}:" not in cfg_text:
                missing.append(f"curriculum-stages.js -> config.js missing {va}")

    # 检查全部 data/*.json 中引用的音频文件
    for jf in sorted((ROOT / "data").glob("*.json")):
        data = json.loads(jf.read_text(encoding="utf-8"))
        ba = data.get("briefAudio")
        if ba and not (ASSETS / "audio" / "voice" / ba).exists():
            missing.append(f"{jf.name} -> assets/audio/voice/{ba}")
        for q in data.get("quests", []):
            if q.get("audio") and not (ASSETS / "audio" / "voice" / q["audio"]).exists():
                missing.append(f"{jf.name} -> assets/audio/voice/{q['audio']}")
            if q.get("sfx") and not (ASSETS / "audio" / "sfx" / q["sfx"]).exists():
                missing.append(f"{jf.name} -> assets/audio/sfx/{q['sfx']}")
        for item in data.get("takeoffPool", []):
            for k in ("listenDrag", "speech"):
                blk = item.get(k) or {}
                if blk.get("audio") and not (ASSETS / "audio" / "voice" / blk["audio"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/voice/{blk['audio']}")
                if blk.get("sfx") and not (ASSETS / "audio" / "sfx" / blk["sfx"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/sfx/{blk['sfx']}")
        for mod in data.get("modules", []):
            for q in mod.get("quests", []):
                if q.get("audio") and not (ASSETS / "audio" / "voice" / q["audio"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/voice/{q['audio']}")
                if q.get("sfx") and not (ASSETS / "audio" / "sfx" / q["sfx"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/sfx/{q['sfx']}")

    # 检查 episodes-story.js 引用的所有整集 3D 电影 videoUrl
    es_path = ROOT / "js" / "episodes-story.js"
    if es_path.exists():
        es_text = es_path.read_text(encoding="utf-8")
        for vu in set(re.findall(r"videoUrl:\s*'([^']+)'", es_text)):
            if not (ROOT / vu).exists():
                missing.append(f"episodes-story.js -> {vu}")

    # 检查 engine-fitness-break.js 内置街舞示范 video 与 engine-holiday-egg.js 节日彩蛋 video
    fb_path = ROOT / "js" / "engine-fitness-break.js"
    if fb_path.exists():
        fb_text = fb_path.read_text(encoding="utf-8")
        for bu in set(re.findall(r"builtinDemoUrl:\s*'([^']+)'", fb_text)):
            if not (ROOT / bu).exists():
                missing.append(f"engine-fitness-break.js -> {bu}")
    he_path = ROOT / "js" / "engine-holiday-egg.js"
    if he_path.exists():
        he_text = he_path.read_text(encoding="utf-8")
        for hu in set(re.findall(r"videoUrl:\s*'([^']+)'", he_text)):
            if hu and not (ROOT / hu).exists():
                missing.append(f"engine-holiday-egg.js -> {hu}")

    # 检查 v36 全部 28 幅看图说话/写话绘本插画 assets/img/stories/*.webp
    story_art_keys = []
    for mod_name in ("story-illustrations.js", "writing-illustrations.js"):
        mod_path = ROOT / "js" / mod_name
        if mod_path.exists():
            mod_text = mod_path.read_text(encoding="utf-8")
            keys = re.findall(r"file:\s*'([a-z0-9_]+)'", mod_text)
            story_art_keys.extend(keys)
            for k in keys:
                wp = ASSETS / "img" / "stories" / f"{k}.webp"
                if not wp.exists():
                    missing.append(f"{mod_name} -> assets/img/stories/{k}.webp")
    if story_art_keys:
        if len(story_art_keys) != 28 or len(set(story_art_keys)) != 28:
            print(f"  [FAIL] 绘本插画引用数量异常: total={len(story_art_keys)}, unique={len(set(story_art_keys))}")
            raise SystemExit(1)
        print(f"  [PASS] 看图说话/写话 3D 绘本插画校验：共 {len(story_art_keys)} 幅引用已核验（assets/img/stories/*.webp）！")

    if missing:
        print("发现缺失引用:")
        for m in missing:
            print(f"  [MISSING] {m}")
        raise SystemExit(1)
    print("  [PASS] 全部配置与题库引用的图片、视频、语音、音效文件 100% 齐全，零缺失！")

    # 校验课堂进度三科编排（curriculum-stages.js）100% 覆盖 122 题，零错配、零遗漏
    cs_path = ROOT / "js" / "curriculum-stages.js"
    if cs_path.exists():
        cs_text = cs_path.read_text(encoding="utf-8")
        pairs = re.findall(r"src:\s*'([^']+)',\s*id:\s*'([^']+)'", cs_text)
        all_ids: dict[str, set[str]] = {}
        for jf in sorted((ROOT / "data").glob("*.json")):
            data = json.loads(jf.read_text(encoding="utf-8"))
            src_key = data.get("zoneId") or jf.stem.split("_")[0]
            items = data.get("missions") or data.get("quests") or [q for m in data.get("modules", []) for q in m.get("quests", [])]
            all_ids[src_key] = {x["id"] for x in items}
        mapped = set(pairs)
        total_orig = sum(len(v) for v in all_ids.values())
        bad_refs = [(s, i) for s, i in pairs if i not in all_ids.get(s, set())]
        # 允许引用独立写话工坊中的 7 篇看图写话作为每单元压轴写话
        wr_file = ROOT / "data" / "writing" / "cn_writing_workshop.json"
        if wr_file.exists():
            wr_data = json.loads(wr_file.read_text(encoding="utf-8"))
            all_ids["cn_writing"] = {q["id"] for q in wr_data.get("quests", [])}
            bad_refs = [(s, i) for s, i in pairs if i not in all_ids.get(s, set())]
        base_items_total = sum(len(v) for k, v in all_ids.items() if k != "cn_writing")
        unmapped = [(s, i) for s, ids in all_ids.items() if s != "cn_writing" for i in sorted(ids) if (s, i) not in mapped]
        print(f"\n=== 课堂三科编排校验 ===")
        print(f"  全题库主线题数: {base_items_total}（含写话挂载后总计 {len(pairs)}）| 去重数: {len(mapped)}")
        if bad_refs or unmapped or len(pairs) != len(mapped):
            print(f"  [FAIL] 错误引用: {bad_refs} | 漏排: {unmapped}")
            raise SystemExit(1)
        print(f"  [PASS] 全部 {len(pairs)} 道主线题目（含听写/阅读/压轴写话）100% 精准映射，零重复、零漏题！")

    # 校验全部 JS 模块语法与静态导入路径存在性
    print("\n=== ES Module 语法与导入路径校验 ===")
    import shutil
    node_bin = shutil.which("node")
    js_files = sorted((ROOT / "js").glob("*.js"))
    for jf in js_files:
        text = jf.read_text(encoding="utf-8")
        for imp in re.findall(r"from\s+['\"](\./[^'\"]+)['\"]", text):
            clean = imp.split("?")[0]
            target = (jf.parent / clean).resolve()
            if not target.exists():
                print(f"  [FAIL] {jf.name} 导入了不存在的模块: {imp}")
                raise SystemExit(1)
        if node_bin:
            # 严格按 ES Module 模式做完整语法编译校验（防止 node --check 默认 CJS 漏检 ESM 错误）
            res = subprocess.run(
                [node_bin, "--check", "--input-type=module"],
                input=text,
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            if res.returncode != 0:
                print(f"  [FAIL] ESM 语法错误 {jf.name}:\n{res.stderr}")
                raise SystemExit(1)
    print(f"  [PASS] 全部 {len(js_files)} 个 JS 模块语法与 import 路径校验通过（node={bool(node_bin)}）！")

    # 校验 CloudBase 云函数语法（CommonJS）
    cf_dir = ROOT / "cloudfunctions"
    if cf_dir.exists() and node_bin:
        cf_files = sorted(cf_dir.glob("*/index.js"))
        for cf in cf_files:
            res = subprocess.run(
                [node_bin, "--check", str(cf)],
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            if res.returncode != 0:
                print(f"  [FAIL] 云函数语法错误 {cf.relative_to(ROOT)}:\n{res.stderr}")
                raise SystemExit(1)
        if cf_files:
            print(f"  [PASS] 全部 {len(cf_files)} 个 CloudBase 云函数语法校验通过！")

    # 校验独立二周目高阶题库 data/upgrade/stage1..7_upgrade.json
    up_dir = ROOT / "data" / "upgrade"
    if up_dir.exists():
        up_files = sorted(up_dir.glob("stage*_upgrade.json"))
        if len(up_files) != 7:
            print(f"  [FAIL] data/upgrade 应包含 7 份升级题库，实际 {len(up_files)} 份")
            raise SystemExit(1)
        up_ids = set()
        up_total = 0
        for uf in up_files:
            ud = json.loads(uf.read_text(encoding="utf-8"))
            wp = ud.get("warmupPool") or []
            qs = ud.get("quests") or []
            caps = [q for q in qs if q.get("capstone")]
            if len(wp) != 3 or len(qs) != 12 or len(caps) != 3:
                print(f"  [FAIL] {uf.name} 题量异常: warmup={len(wp)} quests={len(qs)} capstone={len(caps)}")
                raise SystemExit(1)
            for q in wp + qs:
                qid = q.get("id")
                if not qid or qid in up_ids:
                    print(f"  [FAIL] {uf.name} 重复/缺失 ID: {qid}")
                    raise SystemExit(1)
                up_ids.add(qid)
                if not q.get("intelCard") or not q.get("scaffold") or not q.get("cognitiveTag"):
                    print(f"  [FAIL] {uf.name} 题目缺少认知升级必填字段: {qid}")
                    raise SystemExit(1)
                up_total += 1
        print(f"  [PASS] 独立二周目高阶题库校验通过：{len(up_files)} 份 JSON / 共 {up_total} 题（含每关 3 热身 + 3 闭环）！")

    # 校验独立写话工坊题库 data/writing/cn_writing_workshop.json
    wr_path = ROOT / "data" / "writing" / "cn_writing_workshop.json"
    if wr_path.exists():
        wd = json.loads(wr_path.read_text(encoding="utf-8"))
        wqs = wd.get("quests") or []
        sents = [q for q in wqs if q.get("writingLevel") == "sentence"]
        essays = [q for q in wqs if q.get("writingLevel") == "essay"]
        wids = {q.get("id") for q in wqs if q.get("id")}
        if len(wqs) != 14 or len(sents) != 7 or len(essays) != 7 or len(wids) != 14:
            print(f"  [FAIL] 写话题库异常: total={len(wqs)} sent={len(sents)} essay={len(essays)}")
            raise SystemExit(1)
        for q in wqs:
            for req in ("stageId", "sceneKey", "title", "promptCn", "fourElements", "wordBank", "sampleWriting"):
                if not q.get(req):
                    print(f"  [FAIL] 写话题 {q.get('id')} 缺少字段 {req}")
                    raise SystemExit(1)
        print(f"  [PASS] 独立看图写话工坊题库校验通过：{len(wqs)} 题（{len(sents)} 写句子 + {len(essays)} 小作文）！")

    # 校验 v37 英语进阶挑战包 data/en_challenge_pack.json
    ec_path = ROOT / "data" / "en_challenge_pack.json"
    if ec_path.exists():
        ed = json.loads(ec_path.read_text(encoding="utf-8"))
        eqs = ed.get("quests") or []
        spells = [q for q in eqs if q.get("type") == "spell_en"]
        speaks = [q for q in eqs if q.get("type") == "speak_sentence_en"]
        if len(eqs) != 14 or len(spells) != 7 or len(speaks) != 7:
            print(f"  [FAIL] 英语进阶包异常: total={len(eqs)} spell={len(spells)} speak={len(speaks)}")
            raise SystemExit(1)
        spell_words = sum(len(q.get("words") or []) for q in spells)
        for q in spells:
            if not q.get("words") or not all(w.get("word") and w.get("clue") for w in q["words"]):
                print(f"  [FAIL] 拼写题字段缺失: {q.get('id')}")
                raise SystemExit(1)
        for q in speaks:
            if not q.get("targetWords") or not q.get("sampleSentence"):
                print(f"  [FAIL] 造句题字段缺失: {q.get('id')}")
                raise SystemExit(1)
        print(f"  [PASS] 英语进阶挑战包校验通过：{len(eqs)} 题（{len(spells)} 组拼写共 {spell_words} 词 + {len(speaks)} 题口语造句）！")

    # 校验 v42 诗画破门古诗山水画包 data/daily_poems_pack.json（24 首 + stage2~stage7 房间映射）
    dp_path = ROOT / "data" / "daily_poems_pack.json"
    if dp_path.exists():
        dd = json.loads(dp_path.read_text(encoding="utf-8"))
        dps = dd.get("poems") or []
        if len(dps) != 24:
            print(f"  [FAIL] daily_poems_pack.json 应含 24 首古诗，实际 {len(dps)} 首")
            raise SystemExit(1)
        dp_ids = set()
        dp_missing_imgs = []
        for pm in dps:
            pid = pm.get("id")
            if not pid or pid in dp_ids:
                print(f"  [FAIL] daily_poems_pack.json 重复/缺失 ID: {pid}")
                raise SystemExit(1)
            dp_ids.add(pid)
            art = pm.get("artImg") or ""
            if not (ROOT / art).exists():
                dp_missing_imgs.append(art)
            if not pm.get("imageCues") or len(pm.get("lines") or []) < 4:
                print(f"  [FAIL] 古诗字段不完整: {pid}")
                raise SystemExit(1)
        sr_map = dd.get("stageRoomMap") or {}
        mapped_pids = []
        for st_key in ("stage2", "stage3", "stage4", "stage5", "stage6", "stage7"):
            rooms_m = sr_map.get(st_key) or {}
            for rm_key in ("room1", "room2", "room3", "room4"):
                pid = rooms_m.get(rm_key)
                if pid not in dp_ids:
                    print(f"  [FAIL] stageRoomMap 缺失或无效诗 ID: {st_key}.{rm_key} -> {pid}")
                    raise SystemExit(1)
                mapped_pids.append(pid)
        if len(set(mapped_pids)) != 24:
            print(f"  [FAIL] stageRoomMap 应覆盖 24 首不重复古诗，实际去重 {len(set(mapped_pids))}")
            raise SystemExit(1)
        if dp_missing_imgs:
            print(f"  [FAIL] 古诗山水画缺失: {dp_missing_imgs}")
            raise SystemExit(1)
        print(f"  [PASS] 诗画破门题库校验通过：{len(dps)} 首古诗 + 24 间房一对一映射 + {len(dps)} 幅山水画全部齐全！")

    # 校验防缓存版本号全站统一（代码 ?v= 统一，重型媒体长缓存 ?mv= 统一为 m1）
    ver_tags = set()
    media_tags = set()
    html_pages = [p for p in (ROOT / "index.html", ROOT / "parent.html") if p.exists()]
    for p in [*html_pages, *js_files]:
        txt = p.read_text(encoding="utf-8")
        for v in re.findall(r"\?v=(v\d+)", txt):
            ver_tags.add(v)
        for mv in re.findall(r"\?mv=(m\d+)", txt):
            media_tags.add(mv)
    if len(ver_tags) != 1:
        print(f"  [FAIL] 发现不统一的代码防缓存版本号: {sorted(ver_tags)}")
        raise SystemExit(1)
    if len(media_tags) != 1:
        print(f"  [FAIL] 发现不统一的媒体长缓存版本号: {sorted(media_tags)}")
        raise SystemExit(1)
    print(f"  [PASS] 全站代码防缓存版本号统一为 {next(iter(ver_tags))}，重型媒体长缓存版本号统一为 {next(iter(media_tags))}！")


def main() -> None:
    imgs = list_category("图片 assets/img/", ASSETS / "img", (".webp", ".png", ".jpg", ".jpeg"))
    story_imgs = list_category("绘本插画 assets/img/stories/", ASSETS / "img" / "stories", (".webp",)) if (ASSETS / "img" / "stories").exists() else []
    poem_imgs = list_category("古诗山水画 assets/img/poems/", ASSETS / "img" / "poems", (".webp",)) if (ASSETS / "img" / "poems").exists() else []
    vids = list_category("视频 assets/video/", ASSETS / "video", (".mp4",))
    ep_vids = list_category("整集动画片 assets/video/episodes/", ASSETS / "video" / "episodes", (".mp4",)) if (ASSETS / "video" / "episodes").exists() else []
    fit_vids = list_category("街舞示范 assets/video/fitness/", ASSETS / "video" / "fitness", (".mp4",)) if (ASSETS / "video" / "fitness").exists() else []
    hol_vids = list_category("节日彩蛋 assets/video/holidays/", ASSETS / "video" / "holidays", (".mp4",)) if (ASSETS / "video" / "holidays").exists() else []
    voices = list_category("英文配音 assets/audio/voice/", ASSETS / "audio" / "voice", (".mp3",))
    sfx = list_category("游戏音效 assets/audio/sfx/", ASSETS / "audio" / "sfx", (".mp3",))
    print(f"\n总计生成资产: 图片 {len(imgs)} 个 | 绘本插画 {len(story_imgs)} 个 | 古诗画 {len(poem_imgs)} 个 | 过场视频 {len(vids)} 个 | 整集电影 {len(ep_vids)} 个 | 街舞示范 {len(fit_vids)} 个 | 节日彩蛋 {len(hol_vids)} 个 | 语音 {len(voices)} 个 | 音效 {len(sfx)} 个 | 合计 {len(imgs) + len(story_imgs) + len(poem_imgs) + len(vids) + len(ep_vids) + len(fit_vids) + len(hol_vids) + len(voices) + len(sfx)} 个")
    check_references()


if __name__ == "__main__":
    main()
