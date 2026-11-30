#!/usr/bin/env bash
set -euo pipefail

image=docker.n8n.io/n8nio/n8n:2.49.7
scratch=$(mktemp -d)
volume="review-spinout-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$$"
cleanup() {
  docker volume rm "$volume" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT
mkdir "$scratch/import" "$scratch/out"
chmod a+w "$scratch/out"
docker volume create "$volume" >/dev/null
docker pull "$image"
for path in workflows/*.json; do
  slug=$(basename "$path" .json)
  id="spinout${slug//-/}"
  jq --arg id "$id" '.id = $id' "$path" > "$scratch/import/$slug.json"
done
n8n() {
  docker run --rm --network none -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false \
    -v "$volume:/home/node/.n8n" -v "$scratch/import:/inputs:ro" -v "$scratch/out:/out" "$image" "$@"
}
n8n import:workflow --separate --input=/inputs
n8n export:workflow --all --output=/out/imported.json
for path in "$scratch/import/"*.json; do
  slug=$(basename "$path" .json)
  id=$(jq -r .id "$path")
  n8n execute --id="$id" --rawOutput > "$scratch/out/$slug.log"
done
npm run demo --silent > "$scratch/expected.json"
python3 - "$scratch" "${1:-verification-receipt.json}" <<'PY'
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
expected = json.loads((root / "expected.json").read_text())
sources = sorted((root / "import").glob("*.json"))
imported = json.loads((root / "out/imported.json").read_text())
assert {row["id"] for row in imported} == {json.loads(file.read_text())["id"] for file in sources}
assert len(imported) == len(sources) and all(row["active"] is False for row in imported)
checks = {
    "structured-data": lambda: expected["examples"][0],
    "outreach-draft": lambda: expected["outreach"],
    "channel-drafts": lambda: expected["channels"],
}
outcomes = []
for path in sources:
    lines = (root / "out" / f"{path.stem}.log").read_text().splitlines(keepends=True)
    for index, line in enumerate(lines):
        if not line.startswith("{"):
            continue
        try:
            data = json.JSONDecoder().raw_decode("".join(lines[index:]))[0]
        except ValueError:
            continue
        result = data.get("data", {}).get("resultData", {})
        if not result:
            continue
        assert result["lastNodeExecuted"] == "Evaluate sample" and not result.get("error")
        items = result["runData"]["Evaluate sample"][0]["data"]["main"][0]
        assert len(items) == 1 and items[0]["json"] == checks[path.stem](), path.stem
        outcomes.append(path.stem)
        break
    else:
        raise AssertionError(f"Missing native output for {path.stem}")
receipt = {"n8n_version": "2.49.7", "imported_inactive": len(imported),
           "native_exact_cli_parity": outcomes}
Path(sys.argv[2]).write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt))
PY
