# 룬 기호 SVG 36개 (흰 기호, 64px) → src/public/art/runes/{id}.svg. 바탕 모양·색·등급 테두리는 게임이 그림 (src/game/runeUi.ts)
# 실행: PYTHONUTF8=1 python src/tools/rune_svg.py
import math
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'art', 'runes')


def P(d, w=5):  # 선
    return f'<path d="{d}" fill="none" stroke="#fff" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'


def F(d):  # 채움
    return f'<path d="{d}" fill="#fff"/>'


def C(x, y, r, fill=False, w=5):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff"/>' if fill else f'<circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="#fff" stroke-width="{w}"/>'


def star(x, y, r, n=5, k=0.45, rot=-math.pi / 2):
    pts = []
    for i in range(n * 2):
        rr = r if i % 2 == 0 else r * k
        a = rot + i * math.pi / n
        pts.append(f'{x + math.cos(a) * rr:.1f} {y + math.sin(a) * rr:.1f}')
    return F('M' + ' L'.join(pts) + ' Z')


def arrow(x1, y1, x2, y2, head=8):  # x1,y1 → x2,y2 끝에 꺾쇠
    a = math.atan2(y2 - y1, x2 - x1)
    l = (x2 + math.cos(a + 2.5) * head, y2 + math.sin(a + 2.5) * head)
    r = (x2 + math.cos(a - 2.5) * head, y2 + math.sin(a - 2.5) * head)
    return P(f'M{x1} {y1} L{x2} {y2} M{l[0]:.1f} {l[1]:.1f} L{x2} {y2} L{r[0]:.1f} {r[1]:.1f}')


def flake():
    s = ''
    for i in range(3):
        a = i * math.pi / 3
        c, n = math.cos(a), math.sin(a)
        s += P(f'M{32 - c * 24:.1f} {32 - n * 24:.1f} L{32 + c * 24:.1f} {32 + n * 24:.1f}', 4)
        for sgn in (1, -1):  # 끝 가지
            ex, ey = 32 + sgn * c * 16, 32 + sgn * n * 16
            for b in (0.7, -0.7):
                bx, by = math.cos(a + b + (0 if sgn > 0 else math.pi)), math.sin(a + b + (0 if sgn > 0 else math.pi))
                s += P(f'M{ex:.1f} {ey:.1f} L{ex + bx * 8:.1f} {ey + by * 8:.1f}', 3.5)
    return s


GLYPH = {
    # 모양
    'fork': arrow(32, 58, 32, 36, 0) + arrow(32, 36, 16, 12) + arrow(32, 36, 48, 12),
    'multi': arrow(32, 58, 12, 18) + arrow(32, 58, 32, 8) + arrow(32, 58, 52, 18),
    'repeat': P('M12 16 L28 32 L12 48 M32 16 L48 32 L32 48'),
    'echo': C(18, 32, 6, True) + P('M30 20 A16 16 0 0 1 30 44') + P('M40 10 A28 28 0 0 1 40 54'),
    'focus': C(32, 32, 6, True) + arrow(6, 6, 20, 20) + arrow(58, 6, 44, 20) + arrow(6, 58, 20, 44) + arrow(58, 58, 44, 44),
    'spread': C(32, 32, 6, True) + arrow(24, 24, 8, 8) + arrow(40, 24, 56, 8) + arrow(24, 40, 8, 56) + arrow(40, 40, 56, 56),
    'trail': P('M6 22 H30 M2 32 H32 M6 42 H30') + C(46, 32, 10, True),
    'quake': arrow(32, 4, 32, 32) + P('M6 42 H58') + P('M20 42 L14 58 M32 42 V60 M44 42 L50 58', 4),
    'swift': arrow(22, 32, 58, 32) + P('M6 22 H16 M2 32 H14 M6 42 H16'),
    'heavy': F('M12 56 L19 28 H45 L52 56 Z') + P('M24 28 V22 A8 8 0 0 1 40 22 V28'),
    'boomer': P('M16 56 V28 A14 14 0 0 1 44 28 V48') + P('M36 40 L44 50 L52 40'),
    'linger': P('M18 6 H46 M18 58 H46 M21 6 L32 32 L21 58 M43 6 L32 32 L43 58') + F('M26 54 L38 54 L32 44 Z'),
    'quick': C(32, 38, 20) + P('M32 38 L42 26') + P('M26 6 H38 M32 6 V16'),
    'stride': arrow(6, 14, 56, 14) + '<ellipse cx="20" cy="44" rx="6" ry="10" fill="#fff" transform="rotate(-12 20 44)"/>'
              + '<ellipse cx="42" cy="38" rx="6" ry="10" fill="#fff" transform="rotate(-12 42 38)"/>',
    # 효과
    'burn': F('M32 4 C40 16 52 24 50 40 C48 52 40 60 32 60 C24 60 15 53 14 42 C13 31 21 26 24 16 C28 25 31 27 33 30 C36 22 31 13 32 4 Z'),
    'bolt': F('M38 2 L12 36 H29 L24 62 L52 26 H35 Z'),
    'blast': star(32, 32, 28, 8, 0.45),
    'crush': F('M10 22 L32 8 L42 24 L20 38 Z') + P('M32 30 L52 58', 6),
    'frost': flake(),
    'exec': P('M16 60 L40 14', 6) + F('M34 8 C50 6 60 18 58 32 C52 26 45 25 38 28 Z'),
    'daze': star(32, 13, 11) + star(13, 45, 11) + star(51, 45, 11),
    'riposte': P('M10 10 L54 54 M54 10 L10 54') + P('M40 52 L52 40 M12 40 L24 52', 6),
    # 자원
    'thrift': P('M32 6 C32 6 14 30 14 42 A18 18 0 0 0 50 42 C50 30 32 6 32 6 Z') + P('M23 42 H41'),
    'haste': C(38, 34, 19) + P('M38 23 V34 L46 39') + P('M4 24 H12 M2 34 H12 M4 44 H12'),
    'leech': P('M32 6 C32 6 14 30 14 42 A18 18 0 0 0 50 42 C50 30 32 6 32 6 Z') + P('M32 32 V52 M22 42 H42'),
    'siphon': arrow(32, 2, 32, 22) + F('M32 26 C32 26 16 44 16 50 A16 16 0 0 0 48 50 C48 44 32 26 32 26 Z'),
    'charge': P('M8 18 H48 V46 H8 Z', 4) + F('M50 26 H56 V38 H50 Z') + F('M14 24 H25 V40 H14 Z') + F('M30 24 H41 V40 H30 Z'),
    'blood': P('M10 54 L38 26', 6) + P('M30 18 L46 34', 5) + P('M42 22 L54 10', 4) + F('M48 38 C48 38 40 48 40 52 A8 8 0 0 0 56 52 C56 48 48 38 48 38 Z'),
    # 연계
    'link': '<rect x="6" y="22" width="30" height="20" rx="10" fill="none" stroke="#fff" stroke-width="5"/>'
            + '<rect x="28" y="22" width="30" height="20" rx="10" fill="none" stroke="#fff" stroke-width="5"/>',
    'amp': P('M12 30 L32 12 L52 30 M12 48 L32 30 L52 48'),
    # 전설
    'frenzy': P('M50 20 A22 22 0 1 0 54 36') + P('M42 18 L51 20 L52 10') + F('M35 16 L22 34 H31 L28 48 L42 28 H33 Z'),
    'twin': star(22, 26, 16) + star(46, 42, 13),
    'rewind': P('M18 16 A22 22 0 1 1 10 36') + P('M8 8 L17 17 L26 10') + F('M44 22 L28 32 L44 42 Z'),
    'shadow': C(24, 18, 8, True) + F('M10 56 C10 36 38 36 38 56 Z') + C(42, 18, 8, False, 3.5) + P('M28 56 C28 38 56 38 56 56 Z', 3.5),
    'pact': P('M12 10 H42 V54 H12 Z', 4) + P('M18 20 H36 M18 28 H36 M18 36 H30', 3.5) + F('M46 34 C46 34 38 45 38 49 A8 8 0 0 0 54 49 C54 45 46 34 46 34 Z'),
    'reaper': P('M44 6 L22 60', 5) + P('M44 6 C30 2 14 8 6 22 C18 14 32 14 42 18', 5),
}


def svg(body):
    shadow = body.replace('#fff', '#000')  # 아래로 비킨 그림자 (밝은 바탕에서도 보이게)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">\n'
            f'  <g opacity="0.35" transform="translate(1.5 2)">{shadow}</g>\n'
            f'  <g>{body}</g>\n'
            '</svg>\n')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k, body in GLYPH.items():
        with open(os.path.join(OUT, k + '.svg'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(svg(body))
    print(len(GLYPH), 'svg →', os.path.normpath(OUT))
