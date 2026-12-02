# Deploying Celestial Insights on Oracle Cloud (free)

This deploys the current working tree to an **always-on Ubuntu VM**: Node app +
SQLite + Ollama, behind Caddy with HTTPS and a family password.

Automated by `deploy/oracle-bootstrap.sh`:

- Node.js 22, git, build tools
- Ollama (and the model of your choice)
- `npm ci` + production build
- systemd service `celestial`
- **`FAMILY_MODE=1`** — every visitor gets Premium features (no Stripe needed)
- **LiveKit Cloud voice agent** (`celestial-voice` service) — no local LiveKit
  server and no WebRTC ports to expose
- Caddy with automatic Let's Encrypt TLS, gzip, and HTTP basic auth
- DuckDNS update every 5 minutes
- UFW rules for 22/80/443
- Daily SQLite backup to `/var/backups/celestial` (kept 14 days)

You do only the steps below.

> Voice runs through **LiveKit Cloud**, so only ports 22/80/443 are needed.
> Leave the LiveKit URL prompt blank if you do not want voice.

---

## Step 1 — Oracle Cloud account and VM

1. Create an account at <https://www.oracle.com/cloud/free/> (card for identity
   verification; Always Free resources are not charged).
2. **Compute → Instances → Create instance.**
   - Image: **Canonical Ubuntu 24.04**
   - Shape: **Ampere A1.Flex** — Always Free allows up to 4 OCPU / 24 GB. Use at
     least **2 OCPU / 12 GB**. If capacity is unavailable, try another
     availability domain or retry later.
   - Networking: assign a **public IPv4 address** (reserve it so it does not
     change: *Networking → Reserved public IPs*).
   - Add your **SSH public key** (or let Oracle generate a key pair and download
     the private key — you will need that file).
3. Open the ports in the VCN security list (Subnet → Security List → Add Ingress
   Rules):

   | Source | Protocol | Destination port |
   |---|---|---|
   | `0.0.0.0/0` | TCP | `22` |
   | `0.0.0.0/0` | TCP | `80` |
   | `0.0.0.0/0` | TCP | `443` |

4. Note the instance's **public IP** and the SSH user: **`ubuntu`**.

## Step 2 — Free DuckDNS name

1. Sign in at <https://www.duckdns.org>.
2. Create a subdomain, e.g. `myfamily` → `myfamily.duckdns.org`.
3. Copy the **token** shown at the top of the page.

The bootstrap points the subdomain at the VM and keeps it updated.

## Step 2b — LiveKit Cloud (for voice)

Voice does **not** run on the VM; the agent connects outbound to LiveKit Cloud.

1. Create a project at <https://cloud.livekit.io> (free Build plan).
2. In **Settings → Keys**, copy:
   - the **WebSocket URL** (`wss://<project>.livekit.cloud`)
   - the **API key** and **API secret**
3. Create a Google AI Studio key with Gemini Live access:
   <https://aistudio.google.com/apikey>

Have those four values ready for Step 3. Do not use `ws://localhost:7880` —
that is the local-development server.

## Step 3 — Upload and install (one command)

From the project root on your Mac:

```bash
chmod +x deploy/upload.sh deploy/oracle-bootstrap.sh

./deploy/upload.sh ubuntu@<PUBLIC_IP> ~/.ssh/<oracle-private-key>
```

It uploads the working tree (including uncommitted changes), then runs the
bootstrap over SSH. Answer its prompts:

1. DuckDNS domain: `myfamily.duckdns.org`
2. DuckDNS token (hidden)
3. Family login password (hidden, twice)
4. Model choice:
   - `1` — `deepseek-v4.1-flash:cloud` (no download; needs step 4)
   - `2` — `qwen3:4b` (local, ~3 GB, no sign-in)
5. LiveKit Cloud WebSocket URL (leave blank to skip voice)
6. LiveKit API key
7. LiveKit API secret (hidden)
8. Google API key for Gemini Live (hidden)

At the end it prints the URL, HTTPS status, and whether the voice agent
registered with LiveKit Cloud.

## Step 4 — Sign in to Ollama (cloud model only)

On the server:

```bash
ssh ubuntu@<PUBLIC_IP>
ollama signin
```

Open the printed URL in your browser and approve. Verify with:

```bash
ollama list
```

Skip this if you chose the local `qwen3:4b` model.

---

## What you get

- **Site:** `https://myfamily.duckdns.org` — browser asks for the family
  username/password you chose.
- **All features unlocked:** `FAMILY_MODE=1` treats every visitor as Premium.
- **Voice:** LiveKit Cloud + the `celestial-voice` agent service.
- **Service:** `sudo systemctl status celestial`
- **Logs:** `journalctl -u celestial -f` and
  `journalctl -u celestial-voice -f`
- **Database:** `~/celestial/celestial.db`
- **Backups:** `/var/backups/celestial` (daily, 14 days)

## Updating the site later

Run the same upload command from your Mac:

```bash
./deploy/upload.sh ubuntu@<PUBLIC_IP> ~/.ssh/<oracle-private-key>
```

It re-uploads, rebuilds, and restarts. The remote `.env.local` and
`celestial.db` are preserved (they are excluded from the upload).

To upload without re-running the installer:

```bash
./deploy/upload.sh ubuntu@<PUBLIC_IP> ~/.ssh/<key> --no-bootstrap
ssh -t ubuntu@<PUBLIC_IP> 'cd ~/celestial && npm ci && npm run build && sudo systemctl restart celestial && (cd voice && ~/.local/bin/uv sync) && sudo systemctl restart celestial-voice'
```

## Troubleshooting

| Symptom | Check |
|---|---|
| `https://…` times out | Oracle security list has 80/443; `sudo journalctl -u caddy -n 50` |
| Certificate not issued | DNS: `dig +short myfamily.duckdns.org` should equal the VM IP |
| 502 Bad Gateway | `sudo systemctl status celestial`; `journalctl -u celestial -n 50` |
| Readings fail with auth/model error | `ollama list`; run `ollama signin` (cloud model) |
| Voice button: “Could not reach the voice service” | `sudo systemctl status celestial-voice`; check `LIVEKIT_URL` is the **wss://** cloud URL, not localhost |
| Voice agent not registered | `journalctl -u celestial-voice -n 80`; verify the LiveKit key/secret match the project |
| Voice connects but no reply | Check `GOOGLE_API_KEY` and the Gemini Live model; look for `HTTP 404` / `401` in the voice log |
| Site unreachable after reboot | `sudo systemctl status celestial caddy ollama celestial-voice` |
| Locked out after enabling UFW | Oracle console → serial console; port 22 was allowed by the script |

## Notes

- **Family mode:** `FAMILY_MODE=1` is set by the bootstrap. Every visitor is
  treated as Premium, so compatibility, chat, voice, and downloads are open.
  There is no Stripe involvement on this deployment.
- **Voice:** the agent registers with LiveKit Cloud from the VM; no inbound
  WebRTC ports are needed. LiveKit Cloud's free Build plan has usage limits;
  Gemini Live uses the free-tier model `gemini-3.1-flash-live-preview` (free-tier
  content may be used to improve Google products).
- **Cost:** Always Free VM, DuckDNS, Let's Encrypt, LiveKit Cloud free plan, and
  Gemini free tier. The Oracle account requires a card for verification.
- **Secrets:** `.env.local` is written on the server with `600` permissions and
  is never uploaded from your Mac.
- **Updates:** rerunning `deploy/upload.sh` reuses the remote `.env.local`, so
  the domain, DuckDNS token, model, and LiveKit/Gemini keys are not asked again.
  The family password is still requested so the Caddy hash can be rebuilt.
