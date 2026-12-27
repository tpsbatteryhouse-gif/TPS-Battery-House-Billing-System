#!/usr/bin/env bash
set -euo pipefail

# Capture real Node binary before firebase-tools (pkg) modifies child PATH/execpath
NODE_BIN="$(command -v node)"

# Prepend cached JDK 21 bin directory to PATH when available
for jdk_bin in "${HOME}"/.cache/jdk-21/*/bin; do
  if [ -d "${jdk_bin}" ]; then
    export PATH="${jdk_bin}:${PATH}"
    export JAVA_HOME="$(dirname "${jdk_bin}")"
    break
  fi
done

export NO_UPDATE_NOTIFIER=1
if [ ! -w "${HOME}/.config" ]; then
  export XDG_CONFIG_HOME="/tmp/firebase-config"
fi

exec firebase emulators:exec --only firestore --project tps-battery-house "${NODE_BIN} --test --test-concurrency=1 tests/*.rules.test.mjs"
