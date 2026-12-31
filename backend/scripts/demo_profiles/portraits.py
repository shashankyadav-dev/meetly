"""Draws the portrait illustrations of the demo profiles as SVG."""

SKIN_TONES = [
    ("#cb9672", "#b9825f"),
    ("#b57f5b", "#a06d4c"),
    ("#dcae8c", "#c99876"),
    ("#8f5f43", "#7d5138"),
    ("#e6c0a2", "#d2a888"),
]
HAIR_COLOURS = ["#3a2e2c", "#2f2826", "#4b352b", "#5d4032"]
GREY_HAIR = "#a7a19b"
CLOTHES = [
    "#93565c", "#586b5b", "#5b6478", "#8a6d52", "#6f5a73", "#4f6b70", "#a0785a",
]
BACKGROUNDS = [
    "#e9dcd6", "#d9dfd8", "#dcdfe6", "#ebe3d3", "#e3dae4", "#d6e0e1",
    "#ece0d8", "#dfe3d5", "#e6e1dc",
]
FRINGE = "M136 214c-2-52 22-80 64-80s66 28 64 80c-10-32-30-48-54-56-18 22-44 36-74 56Z"
CROP = "M132 206c-12-64 16-104 70-104 54 0 76 38 66 104-6-22-12-36-20-46-32 8-68 6-94-4-10 10-16 26-22 50Z"
SHORT_BACK = "M133 216c-6-72 18-104 67-104s73 32 67 104Z"

# For each style, the shapes behind the head and in front of it.
HAIR_STYLES = {
    "long": (
        "M112 210c0-68 36-112 88-112s88 44 88 112c0 60 14 110 22 158H90c8-48 22-98 22-158Z",
        FRINGE,
    ),
    "wavy": (
        "M114 200c0-62 36-102 86-102s86 40 86 102c0 30 22 44 14 72-6 22 14 38 2 62H98c-12-24 8-40 2-62-8-28 14-42 14-72Z",
        FRINGE,
    ),
    "bob": (
        "M116 206c0-66 34-106 84-106s84 40 84 106c0 34 6 58 10 82H106c4-24 10-48 10-82Z",
        FRINGE,
    ),
    "bun": (
        "M200 42a38 38 0 1 1 0 76 38 38 0 0 1 0-76ZM128 214c-6-70 22-112 72-112s78 42 72 112Z",
        "M136 206c0-46 24-72 64-72s64 26 64 72c-14-26-36-40-64-40s-50 14-64 40Z",
    ),
    "curly": (
        "M200 84c26-8 48 4 56 22 24 6 34 28 28 48 14 18 10 44-8 54H124c-18-10-22-36-8-54-6-20 4-42 28-48 8-18 30-30 56-22Z",
        "M136 206c-4-44 22-70 64-70s68 26 64 70c-8-12-14-24-26-28-10 8-24 6-32-4-10 12-26 12-36 4-12 4-24 14-34 28Z",
    ),
    "short": (SHORT_BACK, CROP),
    "side": (
        SHORT_BACK,
        "M132 208c-14-58 6-106 64-110 48-4 84 26 72 110-6-18-12-32-22-42-38 2-68-8-86-24-6 22-18 40-28 66Z",
    ),
    "beard": (SHORT_BACK, CROP),
}
BEARD = "M136 226c10 20 22 28 64 28s54-8 64-28c0 52-26 84-64 84s-64-32-64-84Z"
GLASSES = (
    '<g fill="none" stroke="#2f2826" stroke-width="5">'
    '<circle cx="173" cy="222" r="19"/><circle cx="227" cy="222" r="19"/>'
    '<path d="M192 220q8-6 16 0"/></g>'
)
BIRTH_YEAR_OF_GREY_HAIR = 1976


def draw_portrait(index: int, hair_style: str, birth_year: int) -> str:
    """Draws the same portrait for the same arguments every time."""
    skin, neck = SKIN_TONES[index % len(SKIN_TONES)]
    background = BACKGROUNDS[index % len(BACKGROUNDS)]
    clothes = CLOTHES[index % len(CLOTHES)]
    hair = (
        GREY_HAIR
        if birth_year <= BIRTH_YEAR_OF_GREY_HAIR
        else HAIR_COLOURS[index % len(HAIR_COLOURS)]
    )
    back, front = HAIR_STYLES[hair_style]

    shapes = [
        f'<rect width="400" height="480" fill="{background}"/>',
        f'<path d="{back}" fill="{hair}"/>',
        f'<path d="M52 480c6-86 62-124 148-124s142 38 148 124Z" fill="{clothes}"/>',
        f'<path d="M170 288h60v66c0 19-13 32-30 32s-30-13-30-32Z" fill="{neck}"/>',
        f'<ellipse cx="200" cy="222" rx="62" ry="78" fill="{skin}"/>',
    ]
    if hair_style == "beard":
        shapes.append(f'<path d="{BEARD}" fill="{hair}"/>')
    shapes.append(f'<path d="{front}" fill="{hair}"/>')
    if index % 4 == 1:
        shapes.append(GLASSES)

    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 480" '
        f'preserveAspectRatio="xMidYMid slice">{"".join(shapes)}</svg>\n'
    )
