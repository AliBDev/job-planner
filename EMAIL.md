# Booking email with terms (setup)

When a job is created with a customer email, the customer gets one email with their booking details and the terms. Sent through Resend from your own domain.

**Who gets it:** any new job with a valid email, unless "We know this client" is ticked, the job is cancelled, or it is a demo job. Edits never send another one. Each job is logged in Firestore under `mailLog/{jobId}` (`sent` or `failed` with the reason).

**Wording:** edit `TERMS` in `functions/disclaimer.js`, then redeploy. Have a solicitor read it.

## One-off setup

1. **Find where the domain's DNS lives.** Go to https://lookup.icann.org, search `customremapsuk.com`, and read the *Name servers*. `...ns.cloudflare.com` means Cloudflare; `...googledomains.com` or `domains.google` means Google; otherwise it is the company you bought the domain from.
2. **Resend account.** Sign up at https://resend.com (free: 3,000 emails a month, 100 a day). *Domains > Add domain* > `customremapsuk.com`, region **Ireland (eu-west-1)**. Resend shows a few DNS records. Add them at your DNS host (they sit on a `send` subdomain, so your normal email is not affected). Press *Verify* and wait until it says Verified.
3. **API key.** Resend *API Keys > Create*, permission **Sending access**. Copy it (shown once).
4. **Store the key as a secret.** In the repo folder: `firebase functions:secrets:set RESEND_API_KEY` and paste it. Say yes if asked to enable Secret Manager.
5. **Sender and reply address (optional).** Create `functions/.env` containing:
   ```
   MAIL_FROM=Custom Remaps UK <bookings@customremapsuk.com>
   MAIL_REPLY_TO=faisal@example.com
   ```
   Replies go to `MAIL_REPLY_TO`. This file is ignored by git.
6. **Deploy.** `git pull`, then `firebase deploy --only functions`.

## Test it
Create a unit job with your own email address (untick "We know this client"). The email should arrive within a minute. If not, open Firestore > `mailLog` > that job's ID and read `status` and `error`.

## Common problems
- `Resend 403 ... domain is not verified`: step 2 is not finished, or `MAIL_FROM` uses a different domain.
- Nothing in `mailLog`: the job had no valid email, the client was ticked as known, or the functions were not redeployed.
- Lands in junk: check Resend shows the domain Verified (SPF and DKIM), and avoid sending test emails to the same address repeatedly.
