#!/usr/bin/env bash
# Corre typecheck, suite completa, ensayo de carga y respaldo, y guarda la salida en .ayp-local/evidencia-<entrega>/.
# Uso: bash scripts/verificacion-completa.sh 012
set -u
entrega="$1"
dir=".ayp-local/evidencia-$entrega"
mkdir -p "$dir"
E="$dir/verificacion-completa.txt"
{
  echo "== $(date -Iseconds) typecheck"; pnpm run typecheck; echo "exit=$?"
  echo "== test"; pnpm test; echo "exit=$?"
  echo "BUILD_ID $(cat .next/BUILD_ID)"
  echo "== carga"; node --env-file=.env.local scripts/ensayar-carga.mjs; echo "exit=$?"
  echo "== respaldo"; node --env-file=.env.local scripts/ensayar-respaldo.mjs; echo "exit=$?"
} > "$E" 2>&1
cp .ayp-local/evidencia-010/carga-local.json "$dir/carga-local.json"
grep -E "^exit=" "$E" | tr '\n' ' '; echo
echo "pass $(grep -E '^ℹ pass' "$E" | awk '{s+=$3} END {print s}') fail $(grep -E '^ℹ fail' "$E" | awk '{s+=$3} END {print s}') integracion $(grep -E '^ℹ pass' "$E" | head -1 | awk '{print $3}')"
grep -E "^BUILD_ID" "$E"
grep -E '"evidencia"|recuperarYVerificarMs' "$E"
grep -E "^✖" "$E" | head -5
node -e 'const j=require("./'"$dir"'/carga-local.json");console.log("carga", JSON.stringify({frioP95:j.arranqueEnFrio?.p95Ms,calienteP95:j.lecturaSimultanea.p95Ms,aprobados:j.contencionCupos.aprobados,sinCupo:j.contencionCupos.rechazadosSinCupo,refs:j.idempotenciaParalela.referenciasUnicas}))'
