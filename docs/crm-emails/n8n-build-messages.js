// New code for the n8n node "Build Messages" in the workflow "WALKFLOW CRM — Automation".
// NOT applied yet. It sends the same plain-text email as today, and when the email also has an "html" version
// (the enquiry confirmation and the proposal follow-up, after migration 0042) it sends both, as one email
// (multipart/alternative), so mail apps show the branded version and plain-text readers still get the words.
const FROM = 'WALKFLOW <hello@walkflow.tech>';
const REPLY_TO = 'hello@walkflow.tech';
const oneLine = (s) => String(s === undefined || s === null ? '' : s).replace(/[\r\n]+/g, ' ').trim();
const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=');
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const wrap = (s) => Buffer.from(String(s), 'utf8').toString('base64').replace(/.{1,76}/g, (l) => l + '\r\n');
return $input.all().map((item) => {
  const e = item.json;
  const head = ['From: ' + FROM, 'To: ' + oneLine(e.to), 'Reply-To: ' + REPLY_TO, 'Subject: ' + word(oneLine(e.subject)), 'MIME-Version: 1.0'];
  let mime;
  if (typeof e.html === 'string' && e.html.length > 0) {
    const boundary = 'wf' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    mime = head.concat([
      'Content-Type: multipart/alternative; boundary="' + boundary + '"', '',
      '--' + boundary, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(e.body),
      '--' + boundary, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(e.html),
      '--' + boundary + '--', ''
    ]).join('\r\n');
  } else {
    mime = head.concat(['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(e.body)]).join('\r\n');
  }
  return { json: { raw: b64url(mime) } };
});
