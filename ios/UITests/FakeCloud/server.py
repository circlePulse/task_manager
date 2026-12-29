#!/usr/bin/env python3
"""A stand-in for the Supabase project, for FilesTests.swift: one account, one task with a file
attached "on the laptop", and a files bucket with the real one's rules (names in plain letters, a
largest size). Made-up data, kept in memory. Point the app at it with
SUPABASE_HOST = localhost:8443 in Config/Supabase.xcconfig, and trust its certificate in the simulator:

  openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj /CN=localhost \
    -addext subjectAltName=DNS:localhost -addext extendedKeyUsage=serverAuth
  python3 server.py cert.pem key.pem & xcrun simctl keychain <device> add-root-cert cert.pem

/_down and /_up drop and restore the connection; /_state says what it holds."""
import base64, json, re, ssl, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

UID = "11111111-1111-4111-8111-111111111111"
ATT = "22222222-2222-4222-8222-222222222222"
LARGEST = 5 * 1024 * 1024
OLD = "2026-01-01T00:00:00.000Z"
down = False
seq = 0
records, files = {}, {}


def pdf(text):
    """A one-page PDF saying `text`."""
    draw = f"BT /F1 28 Tf 60 700 Td ({text}) Tj ET".encode()
    parts = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
             b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
             b"<</Length %d>>stream\n%s\nendstream" % (len(draw), draw), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    out, at = b"%PDF-1.4\n", []
    for i, p in enumerate(parts, 1):
        at.append(len(out)); out += b"%d 0 obj\n%s\nendobj\n" % (i, p)
    x = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % a for a in at)
    return out + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % x


def merge(kind, id, data, clock):
    global seq
    r = records.setdefault((kind, id), {"kind": kind, "id": id, "data": {}, "clock": {}})
    for k, ts in clock.items():
        if ts >= r["clock"].get(k, ""):
            r["data"][k] = data.get(k); r["clock"][k] = ts
    seq += 1; r["seq"] = seq; r["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime())
    return r


def seed(kind, id, **data): merge(kind, id, data, {k: OLD for k in data})


def para(t): return {"type": "paragraph", "content": [{"type": "text", "text": t}]}


seed("spaces", "sp1", name="Institute", color="#E6BF5C", order=0)
seed("tasks", "cloud1", title="Study for midterm", spaceId="sp1", status="open", createdAt="2026-01-01T09:00", order=0,
     doc={"type": "doc", "content": [para("From the laptop:"),
          {"type": "fileCard", "attrs": {"name": "كتاب الطهارة.pdf", "size": "1 KB", "attachmentId": ATT}}, para("Write here")]})
seed("attachments", ATT, taskId="cloud1", name="كتاب الطهارة.pdf", size=600, mime="application/pdf", path=f"{UID}/{ATT}/_.pdf")
files[f"{UID}/{ATT}/_.pdf"] = pdf("Opened from the cloud")


def token():
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b"=").decode()
    exp = int(time.time()) + 86400
    user = {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "test@example.com", "app_metadata": {}, "user_metadata": {},
            "identities": [], "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z"}
    return {"access_token": f'{enc({"alg": "HS256", "typ": "JWT"})}.{enc({"sub": UID, "exp": exp, "role": "authenticated"})}.c2ln', "token_type": "bearer",
            "expires_in": 86400, "expires_at": exp, "refresh_token": "again", "user": user}


class Cloud(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, body, code=200, kind="application/json"):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def body(self):
        if "chunked" in self.headers.get("Transfer-Encoding", ""):
            out = b""
            while n := int(self.rfile.readline().strip(), 16): out += self.rfile.read(n); self.rfile.readline()
            self.rfile.readline(); return out
        return self.rfile.read(int(self.headers.get("Content-Length", 0)))

    def handle_any(self):
        global down
        u = urlparse(self.path); path = unquote(u.path); got = self.body()
        if path == "/_down": down = True; return self.reply({})
        if path == "/_up": down = False; return self.reply({})
        if path == "/_state": return self.reply({"files": {k: len(v) for k, v in files.items()}, "attachments": [r["data"] for (k, _), r in records.items() if k == "attachments"], "doc": records[("tasks", "cloud1")]["data"]["doc"]})
        if down: self.close_connection = True; return self.connection.close()
        if path.endswith("/token"): return self.reply(token())
        if path.endswith("/user"): return self.reply(token()["user"])
        if path.endswith("/rpc/push_records"): return self.reply([merge(i["kind"], i["id"], i["data"], i["clock"]) for i in json.loads(got)["items"]])
        if path.endswith("/rest/v1/records"):
            after = int(parse_qs(u.query)["seq"][0].split(".")[1])
            return self.reply(sorted((r for r in records.values() if r["seq"] > after), key=lambda r: r["seq"]))
        if m := re.search(r"/object/(?:authenticated/)?attachments/(.+)$", path):
            key = m[1]
            no = lambda code, err, msg: self.reply({"statusCode": str(code), "error": err, "message": msg}, 400)
            if self.command == "GET": return self.reply(files[key], kind="application/octet-stream") if key in files else no(404, "not_found", "Object not found")
            if not re.fullmatch(r"[\w/!\-.*'() &$@=;:+,?]+", key, re.ASCII): return no(400, "InvalidKey", f"Invalid key: {key}")
            if not key.startswith(UID + "/"): return no(403, "Unauthorized", "new row violates row-level security policy")
            # The file is the form part with a filename.
            edge = b"--" + re.search(r'boundary="?([^";]+)', self.headers["Content-Type"])[1].encode()
            part = next(p for p in got.split(edge) if b"filename=" in p.split(b"\r\n\r\n")[0])
            data = part.split(b"\r\n\r\n", 1)[1][:-2]
            if len(data) > LARGEST: return no(413, "Payload too large", "The object exceeded the maximum allowed size")
            files[key] = data
            return self.reply({"Key": "attachments/" + key, "Id": key.split("/")[1]})
        self.reply([] if "/rest/" in path else {}, 200 if "/rest/" in path else 404)

    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = handle_any

    def log_message(self, f, *a): print(time.strftime("%H:%M:%S"), f % a, flush=True)


if __name__ == "__main__":
    s = ThreadingHTTPServer(("localhost", 8443), Cloud)
    c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(sys.argv[1], sys.argv[2])
    s.socket = c.wrap_socket(s.socket, server_side=True, do_handshake_on_connect=False)
    print("ready", flush=True); s.serve_forever()
