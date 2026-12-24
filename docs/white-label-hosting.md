# Hosting for white labelling

What has to exist before firms can use their own look on the internet.

| Needed | Why | Setting |
|---|---|---|
| A main domain, such as `app.example.com` | The app's own address | `WEB_APP_URL`, `PLATFORM_BASE_DOMAIN` |
| A DNS record for `*.app.example.com` to the web server | Every firm gets `<name>.app.example.com` | none |
| A host name firms point to, such as `connect.app.example.com` | Goes in the firm's first DNS record; keep it for good | `PARTNER_DOMAIN_TARGET` (left out: the main domain) |
| The API under `/api` on every address, firms' own included | The browser keeps the sign-in cookie to one site (`docs/security/single-active-session.md`), so a firm's page must reach the API on its own address | Build the portals with `VITE_API_URL=/api/v1` |
| One public address for the API | Logos in emails, and the phone app | `API_PUBLIC_URL`, `EXPO_PUBLIC_API_URL` |
| A web server that gets certificates by itself | `https` on addresses added later | below |

## Web server

With Caddy, certificates are made when an address is first opened. Caddy asks the API first, so nobody can make it request certificates for strangers' domains.

```
{
	on_demand_tls {
		ask http://api:3200/api/v1/public/brand/domain-check
	}
}

(api) {
	handle /api/* {
		reverse_proxy api:3200
	}
}

admin.example.com {
	import api
	handle {
		root * /srv/admin
		try_files {path} /index.html
		file_server
	}
}

https:// {
	tls {
		on_demand
	}
	import api
	handle {
		root * /srv/web
		try_files {path} /index.html
		file_server
	}
}
```

The proxy must pass the `Host` header on unchanged, as Caddy does: the API accepts the sign-in cookie only from a page on the same host or on the platform's own.

This is a starting point and has not been run on a server yet.

## What a firm does

Adds the two records shown in the admin portal where it bought its domain, then presses "Check now". Some providers do not allow the first record (CNAME) on a bare domain such as `sharma.in`, so use `books.sharma.in`.
