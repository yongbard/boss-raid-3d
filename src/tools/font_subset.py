"""게임 글꼴: Gowun Batang 굵게에서 게임 코드에 나오는 글자만 담아 woff 로 줄인다 (폰에서 처음 불러오기).

python src/tools/font_subset.py
- 입력: data/fonts/GowunBatang-Bold.ttf, data/fonts/OFL.txt (github.com/google/fonts 의 ofl/gowunbatang)
- 나옴: src/public/fonts/gowun-batang-700.woff, src/public/fonts/OFL.txt
- 새 글자(아이템 이름 등)를 넣으면 다시 돌린다. 없으면 그 글자만 다른 글꼴로 나온다
"""
import shutil
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

SRC, DATA, OUT = Path('src'), Path('data/fonts'), Path('src/public/fonts')
MAX_KB = 300  # 설계 docs/2026-12-10-ui-design.md 의 실패 기준
EXTRA = '♥★◀▶◉×·—…→↓ '  # 일시정지 표시(❚❚)는 글꼴에 없어서 도형으로 그린다

files = [*SRC.rglob('*.ts'), SRC / 'index.html']
hangul = {ch for f in files for ch in f.read_text(encoding='utf-8') if '가' <= ch <= '힣'}
chars = hangul | {chr(c) for c in range(0x20, 0x7f)} | set(EXTRA)
ttf = DATA / 'GowunBatang-Bold.ttf'
cmap = TTFont(ttf).getBestCmap()
missing = sorted(ch for ch in chars if ord(ch) not in cmap)
print('원본에 없는 글자:', ''.join(missing) or '없음')

OUT.mkdir(parents=True, exist_ok=True)
out = OUT / 'gowun-batang-700.woff'
opt = subset.Options(); opt.flavor = 'woff'; opt.layout_features = ['*']
font = subset.load_font(str(ttf), opt)
sub = subset.Subsetter(opt); sub.populate(unicodes=[ord(c) for c in chars]); sub.subset(font)
subset.save_font(font, str(out), opt)
shutil.copy(DATA / 'OFL.txt', OUT / 'OFL.txt')
kb = out.stat().st_size / 1024
print(f'한글 {len(hangul)}자, 전체 {len(chars)}자 → {out} {kb:.0f}KB')
assert kb <= MAX_KB, f'{kb:.0f}KB 가 {MAX_KB}KB 를 넘음'
