# bash sheet.sh <engine result dir> <tag> : original above engine for the key attacks
D=D:/Claude/MDLxL-TestModels/tune-swing/flails; P=D:/Claude/tmp/flails
go(){ n=$1; s="$2"; k=$(echo "$s"|tr -d ' -'); [ -f $P/o-$n-$k.json ] || node frames.mjs $D/original/$n.mdx "$s" 11 $P/o-$n-$k.json $3 $4; node frames.mjs "$5/$n.mdx" "$s" 11 $P/e.json $3 $4; python draw.py $P/pics/$6-$n-$k.png "$n - $s   (top: hand-made original, bottom: $6)" orig=$P/o-$n-$k.json $6=$P/e.json; }
go Behemot "Spell Slam" 39,40,41 42 $1 $2; go Behemot "Attack" 39,40,41 42 $1 $2; go Behemot "Walk Fast" 39,40,41 42 $1 $2
go Wolfrider "Attack -1" 26,28 27 $1 $2; go Wolfrider "Attack -2" 26,28 27 $1 $2
go Gor "Attack - 1" 2,3 9 $1 $2; go Gor "Attack Slam" 2,3 9 $1 $2; go Gor "Attack - 2" 2,3 9 $1 $2
go Tauren "Attack - 1" 23,36 37 $1 $2
