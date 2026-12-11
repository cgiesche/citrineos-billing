#!/bin/sh
# Starts the example Compose file (deploy/compose.example.yml) as it is, next
# to stand-ins for CitrineOS, and waits for the healthcheck. Then confirms that
# the service reaches Hasura and the OIDC provider by service name.
#
#   test/deploy/compose-check.sh            builds the image first
#   BILLING_IMAGE=... test/deploy/compose-check.sh   checks that image
#
# Needs Docker with Compose. Everything it starts is removed again.
set -eu

cd "$(dirname "$0")/../.."

export COMPOSE_PROJECT_NAME="citrineos-billing-compose-check"
export CITRINEOS_NETWORK="citrineos-billing-compose-check-citrineos"
example="docker compose -f deploy/compose.example.yml"
stand_ins="docker compose -p ${COMPOSE_PROJECT_NAME}-stand-ins -f test/deploy/stand-ins.compose.yml"

if [ -z "${BILLING_IMAGE:-}" ]; then
  export BILLING_IMAGE="citrineos-billing:compose-check"
  docker build --tag "$BILLING_IMAGE" .
fi

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    $example ps || true
    $example logs --no-color --tail 100 || true
  fi
  $example down --volumes --remove-orphans >/dev/null 2>&1 || true
  $stand_ins down --volumes --remove-orphans >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

$stand_ins up --detach --wait
# --wait returns once every service with a healthcheck reports healthy.
$example up --detach --wait --wait-timeout 180

$example exec -T billing node -e "
const check = async (name, url, init) => {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(name + ' answered with status ' + response.status)
  console.log('reached ' + name + ' at ' + new URL(url).host)
}
await check('the OIDC provider', process.env.OIDC_ISSUER_URL + '/.well-known/openid-configuration')
await check('Hasura', process.env.CITRINEOS_HASURA_URL, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ query: '{ __typename }' }),
})
" --input-type=module

echo "The example Compose file starts and reports healthy."
