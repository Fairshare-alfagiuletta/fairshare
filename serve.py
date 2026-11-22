# Lokale testserver zonder browsercache, zodat je altijd de nieuwste versie ziet.
# Gebruik: python3 serve.py  →  http://localhost:8000
import http.server

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('', 8000), NoCache).serve_forever()
