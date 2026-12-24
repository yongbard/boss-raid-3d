#!/bin/bash
# 원화 + TripoSR 메시 → 뼈대·동작이 든 GLB (data/glb/{이름}.glb). 한 번에 3개씩, 끝나면 optimize-models.mjs 로 줄인다
# bash src/tools/models.sh [이름 ...]
cd "$(dirname "$0")/../.."
A=../warcraft_usemap_1208/data/art
B="${BLENDER:-/c/Users/USER/blender/blender-5.3.1-windows-x64/blender.exe}"
one() { "$B" -b -t 3 -P src/tools/blend/$2.py -- $A/$1/$3 $A/$1/$4 data/glb/$1.glb "${@:5}" > logs/blend_$1.log 2>&1; grep -E "export done|Error|weights|bow sep" logs/blend_$1.log; }
run() { case $1 in
  archer) one archer human tsr2/0 front_clean.png --kind archer --bow "718,225;690,260;697,330;700,420;680,500;655,550;625,630;570,720;500,790;450,850;435,895" ;;
  guard) one guard human tsr/0 front.png --kind guard --hands "233,613;587,533" --bow "280,567;240,665;150,790;60,904" ;;
  astro) one astro human tsr/0 front.png --kind astro --hands "189,467;669,620" --bow "169,180,90;169,280,90;178,360;189,467;243,1053" ;;
  mushroom|queen|deep) one $1 $1 tsr/0 front.png ;;
  beetle) one beetle beetle tsr/0 front.png --yaw 60 ;;
esac; }
for n in ${@:-mushroom queen deep archer guard astro beetle}; do
  while (( $(jobs -rp | wc -l) >= 3 )); do sleep .3; done
  run $n &
done
wait
