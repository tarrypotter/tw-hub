"""Minimal parser for the JS object/array literals used in TWP and WAH sources."""
import re


class Tok:
    def __init__(self, s):
        self.s = s
        self.i = 0

    def skip(self):
        while self.i < len(self.s) and self.s[self.i] in " \t\r\n,":
            if self.s[self.i] == ",":
                # comma is a separator handled by callers; skip whitespace only
                return
            self.i += 1

    def ws(self):
        while self.i < len(self.s) and self.s[self.i] in " \t\r\n":
            self.i += 1

    def value(self):
        self.ws()
        c = self.s[self.i]
        if c == "{":
            return self.obj()
        if c == "[":
            return self.arr()
        if c == "'" or c == '"':
            return self.string()
        m = re.match(r"-?\d+(?:\.\d+)?", self.s[self.i:])
        if m:
            self.i += m.end()
            t = m.group(0)
            return float(t) if "." in t else int(t)
        m = re.match(r"[A-Za-z_$][\w$]*", self.s[self.i:])
        if m:
            self.i += m.end()
            w = m.group(0)
            return {"true": True, "false": False, "null": None}.get(w, w)
        raise ValueError("unexpected %r at %d" % (c, self.i))

    def string(self):
        q = self.s[self.i]
        self.i += 1
        out = []
        while True:
            c = self.s[self.i]
            if c == "\\":
                n = self.s[self.i + 1]
                out.append({"n": "\n", "t": "\t", '"': '"', "'": "'", "\\": "\\", "/": "/"}.get(n, n))
                self.i += 2
                continue
            if c == q:
                self.i += 1
                return "".join(out)
            out.append(c)
            self.i += 1

    def arr(self):
        assert self.s[self.i] == "["
        self.i += 1
        out = []
        while True:
            self.ws()
            if self.s[self.i] == "]":
                self.i += 1
                return out
            out.append(self.value())
            self.ws()
            if self.s[self.i] == ",":
                self.i += 1

    def obj(self):
        assert self.s[self.i] == "{"
        self.i += 1
        out = {}
        while True:
            self.ws()
            if self.s[self.i] == "}":
                self.i += 1
                return out
            if self.s[self.i] in "'\"":
                k = self.string()
            else:
                m = re.match(r"[A-Za-z_$][\w$]*", self.s[self.i:])
                if not m:
                    raise ValueError("bad key at %d" % self.i)
                k = m.group(0)
                self.i += m.end()
            self.ws()
            assert self.s[self.i] == ":", (k, self.s[self.i - 5:self.i + 5])
            self.i += 1
            out[k] = self.value()
            self.ws()
            if self.s[self.i] == ",":
                self.i += 1


def parse_block(src, marker):
    """Parse the literal that follows `marker` (e.g. 'const projects=') up to its matching close."""
    start = src.index(marker) + len(marker)
    t = Tok(src)
    t.i = start
    return t.value()
