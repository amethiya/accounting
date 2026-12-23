# Bills by WhatsApp: setup

The app talks to Meta directly (WhatsApp Cloud API), with no company in between. It is off until all five settings below are filled in. Prices were read in December 2026 on third-party pages and must be checked with Meta.

## What to get

1. A Meta Business account, with the business verified.
2. A phone number that can receive an SMS or a call and is not in use on WhatsApp. A number in use must first be deleted from the WhatsApp app on the phone.
3. The app on a public address with https. Meta cannot reach a computer in the office.
4. Billing in Indian rupees set in the Meta account.

## Settings on the API server

| Setting | Where it comes from |
|---|---|
| `WHATSAPP_NUMBER` | the number, digits with country code, such as 919876543210 |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta app, WhatsApp, API setup |
| `WHATSAPP_ACCESS_TOKEN` | Meta Business settings, system user, permanent token with `whatsapp_business_messaging` |
| `WHATSAPP_APP_SECRET` | Meta app, Settings, Basic |
| `WHATSAPP_VERIFY_TOKEN` | any secret of 16 or more characters you make up |

Then, in the Meta app under WhatsApp, Configuration, set the webhook to `https://<your address>/api/v1/whatsapp/webhook`, enter the same verify token, and subscribe to `messages`. The number must be registered for the Cloud API with a six-digit PIN.

## Check

Send a photo with the caption "sales" from the mobile number of a customer's login. An answer comes within a few seconds and the photo is in Customer papers with a WhatsApp mark.

## Never

Keep the token and the app secret out of the code, tickets and chat. A message whose signature does not match the app secret is refused.
