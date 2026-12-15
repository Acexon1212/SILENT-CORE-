# SILENT-CORE Android signing key setup

This is a one-time setup for production Android signing. The signing key must be backed up and kept for the lifetime of the app. Future app updates must use the same key.

## Important safety rules

- Never paste the keystore, its base64 text, or either password into a chat, issue, pull request, or source file.
- Do not commit generated signing files to this repository.
- Keep a second secure backup of the `.jks` file outside Codespaces before deleting or stopping the Codespace.
- Anyone with the keystore and passwords can sign an app as SILENT-CORE. Treat them like account credentials.

## Generate the key in GitHub Codespaces

1. Open [GitHub Codespaces](https://github.com/codespaces) and create a Codespace for this repository, branch `feature/multi-user-auth`.
2. Open the terminal in the Codespace.
3. If `keytool` is unavailable, install Java 21:
   ```bash
   sudo apt-get update
   sudo apt-get install -y openjdk-21-jdk-headless
   ```
4. Run:
   ```bash
   bash scripts/generate-android-signing-key.sh
   ```
5. When prompted, create a strong password. Enter the same password for the keystore and key. Save it in a password manager or another secure place.
6. The script creates:
   - `silent-core-release.jks` — the permanent signing key.
   - `silent-core-release.base64.txt` — the encoded value needed by GitHub Actions.
7. Download the `.jks` file from the Codespaces file explorer to your phone, then make a second secure backup. Do not close/delete the Codespace until you have verified the backup.
8. Open the base64 text file in the editor and copy its entire contents. Do not paste it into this chat.

## Add GitHub Actions secrets

Open the repository's **Settings → Secrets and variables → Actions → New repository secret** page:

https://github.com/Acexon1212/SILENT-CORE-/settings/secrets/actions

Create these four secrets one at a time:

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Entire contents of `silent-core-release.base64.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | Password you created |
| `ANDROID_KEY_ALIAS` | `silent-core` |
| `ANDROID_KEY_PASSWORD` | Same password you created |

After GitHub confirms all four secrets exist, delete `silent-core-release.base64.txt` from the Codespace. Keep the backed-up `.jks` file and password.

## Build a draft release

Only after all four secrets are saved, open **Actions → Publish SILENT-CORE Android release → Run workflow**. Use a new version tag such as `v0.3.0`. The workflow creates a **draft** release with the signed APK and AAB; it does not publish the release automatically.

## If you lose the key

Do not delete or replace the keystore. Losing it can prevent updates to the app signed with that key. If the key is lost, stop and assess the distribution/signing situation before creating another one.
