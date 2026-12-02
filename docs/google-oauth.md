# Google sign-in for Bodi (Drive and Docs)

Bodi makes your essay doc through Google's Drive and Docs APIs, signed in with `chrome.identity`. It asks for **one** permission:

| Scope | What it lets Bodi do |
|---|---|
| `https://www.googleapis.com/auth/drive.file` | See and change **only files Bodi created**. Nothing else in the user's Drive. |

`drive.file` is a **non-sensitive** scope, so Google's restricted-scope security review does not apply. The Docs API `documents.batchUpdate` accepts `drive.file` for files the app created, so we don't need the broader `documents` scope (that one is "sensitive" and would need verification).

**Testing limit.** While the app is in *Testing* mode, up to **100 named test users** can sign in with no Google verification. That covers the pilot. A "This app isn't verified" screen can appear for non-sensitive scopes; testers click **Continue**. You only need verification to go beyond 100 users or to remove that screen.

## Part 1: Google Cloud project (10 minutes)

1. Go to <https://console.cloud.google.com> and sign in with the Google account you want to own this (make a dedicated one for Bodi if you can).
2. Click the project picker at the top, then **New project**. Name it `Bodi`. Click **Create**, then switch to it.
3. Open **APIs & Services > Library**. Search for **Google Drive API**, open it, click **Enable**. Do the same for **Google Docs API**.

## Part 2: OAuth consent screen (10 minutes)

1. Open **APIs & Services > OAuth consent screen** (in newer consoles this is **Google Auth Platform**).
2. User type: **External**. Click **Create**.
3. App name: `Bodi`. User support email: your email. Developer contact email: your email. **Save and continue**.
4. **Scopes** > **Add or remove scopes**. Find `.../auth/drive.file` ("See, edit, create, and delete only the specific Google Drive files you use with this app") and tick it. Add nothing else. **Update**, then **Save and continue**.
5. **Test users** > **Add users**. Add the Google email of every pilot tester (and your own). Up to 100. **Save and continue**.
6. Leave **Publishing status** as **Testing**.

## Part 3: A stable extension ID (5 minutes)

Chrome gives an unpacked extension a new ID unless you pin it, and the OAuth client has to name that ID.

1. Open `chrome://extensions`, turn on **Developer mode**, click **Pack extension**, choose the `extension/` folder, leave the key file blank, click **Pack**. Chrome writes `extension.pem` next to the folder. **Keep it private. Never commit it.**
2. Get the public key from it:
   ```bash
   openssl rsa -in extension.pem -pubout -outform DER | openssl base64 -A
   ```
3. Add the output to `extension/manifest.json` as a new top-level field:
   ```json
   "key": "MIIBIjANBgkqh...paste the whole base64 string..."
   ```
4. Reload the extension. Its ID on `chrome://extensions` is now fixed. Copy it.

(When you publish on the Chrome Web Store, it assigns the ID; use the Developer Dashboard's "Package > View public key" to copy that key into `manifest.json` the same way, so the OAuth client keeps working.)

## Part 4: OAuth client ID (5 minutes)

1. **APIs & Services > Credentials > Create credentials > OAuth client ID**.
2. Application type: **Chrome extension**. Name: `Bodi extension`. Item ID: the extension ID from Part 3. **Create**.
3. Copy the **Client ID** (ends in `.apps.googleusercontent.com`).
4. Open `extension/manifest.json` and replace the placeholder:
   ```json
   "oauth2": {
     "client_id": "1234567890-abc.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/drive.file"]
   }
   ```
5. Reload the extension.

## Part 5: Try it

1. Open Bodi's **Settings** and click **Connect Google**. Sign in with a test-user account. If you see "Google hasn't verified this app", click **Continue** (you're a test user).
2. In the popup choose **Set me up for an essay**, paste a prompt, and go. A new Google Doc appears in your Drive, named after the task, with your header block, Times New Roman 12, double spacing and the outline.
3. Check the file in Drive. It's only listed because Bodi made it. Click **Undo setup** in the side panel and it moves the doc to the trash.

## Good to know

- **Page numbers.** The Docs API can't insert a page-number field, so the MLA running head is just your last name. Add the number with Insert > Page numbers. (If Google adds the field to the API, `lib/docformat.js` is the one place to change.)
- **Revoke access** any time at <https://myaccount.google.com/permissions>.
- **Later scopes** (Google Calendar read-only, Canvas, Notion, Todoist) each need their own consent-screen scope and, for Google's sensitive scopes, a verification review. Add them one at a time. Add a tool to `worker/src/tools.js` (then `npm run sync-tools` in `extension/`) and an executor in `extension/background.js`.
- Tokens are held by Chrome (`chrome.identity`). Bodi never sees your Google password and never stores the token itself.
