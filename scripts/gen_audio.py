"""任务 3-A：使用 edge-tts 批量生成全套英文配音（assets/audio/voice/*.mp3）。
- Rocket Girl (Roxy) 台词与英语听力句：en-US-AnaNeural
- Mayor Bloom 来电与 7 个城区任务简报：en-US-GuyNeural
"""
import asyncio
import json
import re
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
CONFIG_JS = ROOT / "js" / "config.js"
OUT_DIR = ROOT / "assets" / "audio" / "voice"

VOICE_ROXY = "en-US-AnaNeural"
VOICE_MAYOR = "en-US-GuyNeural"

CONFIG_VOICE_SCRIPTS = {
    "mayor_intro.mp3": (
        VOICE_MAYOR,
        "Welcome back, Rocket Girl! This is Mayor Bloom calling from Metro Headquarters. "
        "Villains are jamming seven districts across Metro City. Tap any zone beacon to launch your mission!",
    ),
    "rg_ready.mp3": (
        VOICE_ROXY,
        "Rocket Girl is ready! Let's fly and save Metro City!",
    ),
    "rg_laser_go.mp3": (
        VOICE_ROXY,
        "Heat vision, activate! Zap!",
    ),
    "rg_correct_1.mp3": (
        VOICE_ROXY,
        "Awesome laser shot! Super job!",
    ),
    "rg_correct_2.mp3": (
        VOICE_ROXY,
        "Direct hit! Superhero brain power!",
    ),
    "rg_try_again.mp3": (
        VOICE_ROXY,
        "Almost! Check the rule carefully and try again!",
    ),
    "rg_think_1.mp3": (
        VOICE_ROXY,
        "Hmm, not quite! Think again, you've got this!",
    ),
    "rg_think_2.mp3": (
        VOICE_ROXY,
        "Almost there! Take another close look and try again!",
    ),
    "rg_think_3.mp3": (
        VOICE_ROXY,
        "Oops! Don't worry, check carefully and give it another try!",
    ),
    "rg_think_4.mp3": (
        VOICE_ROXY,
        "Wait a second! Let's think again together. You can do it!",
    ),
    "rg_idle_cheer.mp3": (
        VOICE_ROXY,
        "Take your time! Think carefully, I'm right here with you!",
    ),
    "rg_victory.mp3": (
        VOICE_ROXY,
        "This is me! Everyone is special! Mission accomplished, Metro City is safe!",
    ),
    "brief_stage1.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Weatherman summoned a storm over Metro Square! "
        "Crack 100-range subtraction and smart word problems, unlock Chinese Unit 1 codes and storytelling, "
        "and tidy up your morning and room in English!",
    ),
    "brief_stage2.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Pirate Bonnie Bones is scrambling prices on Shopping Street! "
        "Master Yuan, Jiao, and Fen challenges, solve Chinese dictionary puzzles and picture stories, "
        "and pass the English transport and sports check!",
    ),
    "brief_stage3.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Mad scientist Doctor Odd hacked the Multiplication Power Plant! "
        "Crack the multiplication matrix and brain-teaser puzzles, recite classic poems, tell a picture story, "
        "and scan the Sky and Sea radar!",
    ),
    "brief_stage4.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Thunderhawk is swooping across Metro City skies! "
        "Track North, South, East, and West flight routes, unlock Chinese fable wisdom and storytelling, "
        "and match the four seasons and fruit orders!",
    ),
    "brief_stage5.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Bubbles trapped the Logistics Hub in giant rainbow bubbles! "
        "Complete all four Classification and Zheng Tally missions, rebuild the Mist sentences and tell a story, "
        "and finish Grandma's fruit order!",
    ),
    "brief_stage6.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Professor Ditto locked the Math Plaza Vault with Magic Squares and Number Patterns! "
        "Solve the three-by-three puzzles, write six Hanzi seals, tell the snow story, and activate your Five Senses!",
    ),
    "brief_stage7.mp3": (
        VOICE_MAYOR,
        "Rocket Girl, this is Mayor Bloom! Final showdown at the Frozen Tower! "
        "Defeat Freddie Freeze with your all-unit Math combo, final Hanzi seals, heroic story, and your Unit 10 Superhero Finale!",
    ),
}


def sanitize_brief_for_en_tts(zone_id: str, text: str) -> str:
    """将城区任务简报中夹杂的少量中文词规范为自然英文，并统一 Zone 1/2 反派为 Freddie Freeze。"""
    cleaned = text
    if zone_id in ("zone1", "zone2"):
        cleaned = cleaned.replace("Foggy Bot", "Freddie Freeze")
        cleaned = cleaned.replace("Frost Cipher", "Freddie Freeze")
    cleaned = cleaned.replace("正 tallies", "five-stroke Zheng tallies")
    cleaned = cleaned.replace("元·角·分", "Yuan, Jiao, and Fen")
    cleaned = cleaned.replace("(上北下南，左西右东)", "")
    cleaned = cleaned.replace("9×9", "nine by nine")
    cleaned = re.sub(r"[\u4e00-\u9fff]+", "", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    if cleaned.startswith("Rocket Girl!"):
        cleaned = "Rocket Girl, this is Mayor Bloom! " + cleaned[len("Rocket Girl!"):].strip()
    return cleaned


def collect_voice_tasks() -> list[tuple[str, str, str]]:
    """从 js/config.js 和全部 data/*.json 中收集所有需生成的语音文件。"""
    tasks: dict[str, tuple[str, str]] = {}

    # 1. 验证 js/config.js 中的 voices 引用
    cfg_text = CONFIG_JS.read_text(encoding="utf-8")
    for fname in re.findall(r"'([a-z0-9_]+\.mp3)'", cfg_text):
        if fname in CONFIG_VOICE_SCRIPTS:
            tasks[fname] = CONFIG_VOICE_SCRIPTS[fname]

    # 确保内置核心语音全部收录
    for fname, spec in CONFIG_VOICE_SCRIPTS.items():
        tasks.setdefault(fname, spec)

    # 2. 读取 7 个城区的 briefAudio / briefText (Mayor Bloom)
    for json_path in sorted(DATA_DIR.glob("zone*.json")):
        data = json.loads(json_path.read_text(encoding="utf-8"))
        zone_id = data.get("zoneId", "")
        brief_audio = data.get("briefAudio")
        brief_text = data.get("briefText", "")
        if brief_audio and brief_text:
            tasks[brief_audio] = (VOICE_MAYOR, sanitize_brief_for_en_tts(zone_id, brief_text))

    # 3. 读取 data/zone7_english_u1_u9.json 中的所有英语听力句 (Rocket Girl / Roxy)
    z7_path = DATA_DIR / "zone7_english_u1_u9.json"
    z7 = json.loads(z7_path.read_text(encoding="utf-8"))

    # 先收集 takeoffPool，再由 modules 覆盖（确保保留完整题干句子）
    for item in z7.get("takeoffPool", []):
        for key in ("listenDrag", "speech"):
            block = item.get(key) or {}
            audio = block.get("audio")
            tts_text = block.get("ttsText") or block.get("iseText")
            if audio and tts_text and audio not in CONFIG_VOICE_SCRIPTS:
                tasks.setdefault(audio, (VOICE_ROXY, tts_text.strip()))

    for mod in z7.get("modules", []):
        for q in mod.get("quests", []):
            audio = q.get("audio")
            tts_text = q.get("ttsText") or q.get("displaySentence")
            if audio and tts_text and audio not in CONFIG_VOICE_SCRIPTS:
                tasks[audio] = (VOICE_ROXY, tts_text.strip())

    # 4. 读取 data/en_vocab_expand.json 中的课外英语拓展听力配音
    ev_path = DATA_DIR / "en_vocab_expand.json"
    if ev_path.exists():
        ev = json.loads(ev_path.read_text(encoding="utf-8"))
        for q in ev.get("quests", []):
            audio = q.get("audio")
            tts_text = q.get("ttsText")
            if audio and tts_text:
                tasks[audio] = (VOICE_ROXY, tts_text.strip())

    return [(fname, voice, text) for fname, (voice, text) in sorted(tasks.items())]


async def synthesize_one(fname: str, voice: str, text: str, sem: asyncio.Semaphore) -> tuple[str, float]:
    out_path = OUT_DIR / fname
    if out_path.exists() and out_path.stat().st_size > 500:
        return fname, out_path.stat().st_size / 1024
    async with sem:
        last_err = None
        for attempt in range(3):
            try:
                rate = "-4%" if voice == VOICE_ROXY else "+0%"
                comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
                await comm.save(str(out_path))
                if out_path.exists() and out_path.stat().st_size > 500:
                    return fname, out_path.stat().st_size / 1024
            except Exception as err:
                last_err = err
                await asyncio.sleep(1.2 * (attempt + 1))
        raise RuntimeError(f"语音生成失败 {fname}: {last_err}")


async def main_async() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    tasks = collect_voice_tasks()
    print(f"共识别到 {len(tasks)} 条英文配音任务，开始并发生成...")
    sem = asyncio.Semaphore(4)
    coros = [synthesize_one(fname, voice, text, sem) for fname, voice, text in tasks]
    results = await asyncio.gather(*coros)
    for fname, kb in results:
        print(f"  [OK] {fname:<22} ({kb:.1f} KB)")
    print(f"全部 {len(results)} 条英文配音已写入 {OUT_DIR}")


if __name__ == "__main__":
    asyncio.run(main_async())
