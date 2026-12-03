# Blog comment alert (Telegram) - import into n8n

File: `blog-comment-alert.workflow.json` (Webhook -> check it is a blog comment -> Telegram message). It is imported switched OFF.

## What the website sends
A POST to `https://<your-n8n-host>/webhook/walkflow-business/blog-comment` with the header `X-WalkFlow-Secret`. The body holds `type` ("blog_comment"), `post`, `postUrl`, `name`, `comment` (first 300 characters) and `reviewUrl`. The visitor's email address is never sent. The alert can never stop a comment from being saved (it is best effort).

## Import steps (in your n8n at n8n.walkflow.tech)
1. Make a secret first. In the VS Code terminal run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and copy the result. Keep it private (do not paste it in chat).
2. In n8n open **Credentials**, click **Create credential**, choose **Header Auth**. Set Name = `X-WalkFlow-Secret`, Value = the secret from step 1. Name the credential `WalkFlow Blog Comment Secret` and save.
3. Open **Workflows**, click the arrow next to **Create workflow** (top right) and choose **Import from file**. Pick `docs/n8n/blog-comment-alert.workflow.json`.
4. Click the **Website comment webhook** node. Under **Credential for Header Auth** choose `WalkFlow Blog Comment Secret`.
5. Click the **Send Telegram alert** node. Choose your existing Telegram credential (the one your other WALKFLOW alerts use) and replace `YOUR_TELEGRAM_CHAT_ID` with your own chat ID (same one your other alerts send to).
6. Click **Save**, then switch the **Active** toggle (top right) to on. The production URL only works while the workflow is active.
7. Test it from n8n: open the webhook node, copy the **Production URL**, and check it ends in `/webhook/walkflow-business/blog-comment`.

## If the Telegram node says "Bad request"
This happened on the first live test (3 December 2026) and was fixed by correcting the **Send Telegram alert** node's settings (chat ID / parse mode). The webhook and the website needed no change.

1. Open the **Send Telegram alert** node.
2. Check **Chat ID**: it must be your own chat ID (the one your other alerts send to), not the placeholder `YOUR_TELEGRAM_CHAT_ID`, with no extra spaces or quotes.
3. Check **Parse Mode** (under **Additional Fields**). The message contains text typed by visitors and web addresses, so characters in it can be read by Telegram as formatting and rejected if the mode does not suit them.
4. Save, then leave a new test comment on the blog.

The `.json` file in this folder is the original starter file. It is not an export of the corrected live workflow, so check these two settings after any fresh import.

## Website settings
Add to `.env.local` now (and later to `web.env` on the VPS):

```
N8N_COMMENT_WEBHOOK_URL=https://<your-n8n-host>/webhook/walkflow-business/blog-comment
N8N_COMMENT_SECRET=<the same secret you put in the n8n credential>
```

If `N8N_COMMENT_SECRET` is empty the website falls back to `N8N_ENQUIRY_SECRET`, which would then also have to be the value in the n8n credential. A separate secret is cleaner.
