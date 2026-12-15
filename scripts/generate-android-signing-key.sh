#!/usr/bin/env bash
set -euo pipefail

KEYSTORE_FILE="silent-core-release.jks"
BASE64_FILE="silent-core-release.base64.txt"

if ! command -v keytool >/dev/null 2>&1; then
  echo "keytool is missing. Install a Java JDK (Java 21 recommended), then run this script again."
  exit 1
fi

if [[ -e "$KEYSTORE_FILE" || -e "$BASE64_FILE" ]]; then
  echo "A keystore or base64 file already exists here. Refusing to overwrite it."
  exit 1
fi

echo "Creating the permanent SILENT-CORE Android signing keystore."
echo "Use a strong password and save it securely. Do not send it to anyone."
echo "When keytool asks for the key password, use the SAME password as the keystore password."
echo "For the identity questions, you can enter your own details or press Enter to skip optional fields."
echo

keytool -genkeypair -v \
  -keystore "$KEYSTORE_FILE" \
  -alias silent-core \
  -keyalg RSA \
  -keysize 4096 \
  -validity 10000

echo
echo "Verifying the keystore..."
keytool -list -keystore "$KEYSTORE_FILE" -alias silent-core

echo
echo "Creating the GitHub Actions secret value..."
if base64 --help 2>&1 | grep -q -- '-w'; then
  base64 -w 0 "$KEYSTORE_FILE" > "$BASE64_FILE"
else
  base64 "$KEYSTORE_FILE" | tr -d '\n' > "$BASE64_FILE"
fi

chmod 600 "$KEYSTORE_FILE" "$BASE64_FILE"

echo
echo "SUCCESS."
echo "1. Download and safely back up: $KEYSTORE_FILE"
echo "2. Open $BASE64_FILE in the Codespaces file editor and copy its entire contents into GitHub secret ANDROID_KEYSTORE_BASE64."
echo "3. Add these other GitHub Actions secrets:"
echo "   ANDROID_KEYSTORE_PASSWORD = the password you entered"
echo "   ANDROID_KEY_ALIAS = silent-core"
echo "   ANDROID_KEY_PASSWORD = the same password you entered"
echo
echo "Never commit either generated file to Git. Delete the base64 text file after adding the secret."
