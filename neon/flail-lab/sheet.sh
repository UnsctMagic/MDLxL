# bash sheet.sh <engine result dir> <tag> [Model "Seq"] : original above engine for every attack and spell clip (or only one)
# P = where pictures and posed frames go; FRAMES = pictures per row; LABEL = text for the top row
D=D:/Claude/MDLxL-TestModels/tune-swing/flails; P=${P:-D:/Claude/tmp/flails/opus}; N=${FRAMES:-13}; mkdir -p $P/pics $P/json
cd "$(dirname "$0")"
go(){ n=$1; s="$2"; k=$(echo "$s"|tr -d ' -'); [ -f "$5/$n.mdx" ] || return 0; [ -f $P/json/o-$n-$k-$N.json ] || node frames.mjs $D/original/$n.mdx "$s" $N $P/json/o-$n-$k-$N.json $3 $4; node frames.mjs "$5/$n.mdx" "$s" $N $P/json/e-$6-$n-$k.json $3 $4; python draw.py $P/pics/$6-$n-$k.png "$n - $s   (top: hand-made original, bottom: $6)" orig=$P/json/o-$n-$k-$N.json $6=$P/json/e-$6-$n-$k.json; rm $P/json/e-$6-$n-$k.json; echo $P/pics/$6-$n-$k.png; }
ids(){ case $1 in Behemot) echo 39,40,41 42;; Wolfrider) echo 26,28 27;; Gor) echo 2,3 9;; Tauren) echo 23,36 37;; esac; }
one(){ go "$1" "$2" $(ids $1) "$3" "$4"; }
if [ -n "$3" ]; then one "$3" "$4" "$1" "$2"; exit; fi
for s in "Attack" "Spell Slam" "Walk Fast"; do one Behemot "$s" "$1" "$2"; done
for s in "Attack -1" "Attack -2" "Spell"; do one Wolfrider "$s" "$1" "$2"; done
for s in "Attack - 1" "Attack - 2" "Attack - 3" "Attack Slam" "Spell"; do one Gor "$s" "$1" "$2"; done
one Tauren "Attack - 1" "$1" "$2"
