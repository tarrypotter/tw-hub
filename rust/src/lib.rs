//! TW HUB search engine.
//!
//! The catalog of every app, game and experiment is compiled into the wasm
//! binary. Search, Korean chosung matching, ranking and the lab benchmark all
//! run here; JavaScript only moves strings across the boundary.
//!
//! ABI: buffers returned to JS are `[u32 little-endian length][utf-8 bytes]`.

mod catalog_gen;

use catalog_gen::ITEMS;
use std::sync::OnceLock;

const CHO: [char; 19] = [
    '\u{3131}', '\u{3132}', '\u{3134}', '\u{3137}', '\u{3138}', '\u{3139}', '\u{3141}',
    '\u{3142}', '\u{3143}', '\u{3145}', '\u{3146}', '\u{3147}', '\u{3148}', '\u{3149}',
    '\u{314A}', '\u{314B}', '\u{314C}', '\u{314D}', '\u{314E}',
];

struct Index {
    name_l: String,
    name_c: String,
    hay_l: String,
    hay_c: String,
}

fn is_jamo(c: char) -> bool {
    ('\u{3131}'..='\u{318E}').contains(&c)
}

fn is_syllable(c: char) -> bool {
    ('\u{AC00}'..='\u{D7A3}').contains(&c)
}

/// Chosung of the Hangul in `text`; everything else is dropped so that a run
/// like `ㅂㄱㅈ` can slide across spaces instead of being blocked by them.
fn chosung(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if is_syllable(c) {
            let idx = (c as u32 - 0xAC00) / 588;
            out.push(CHO[idx as usize]);
        } else if is_jamo(c) {
            out.push(c);
        }
    }
    out
}

fn build_index() -> Vec<Index> {
    ITEMS
        .iter()
        .map(|it| {
            let name_l = it.name.to_lowercase();
            // chosung matching reads the short fields only: in a long description
            // a two or three jamo fragment matches by accident.
            let core = format!(
                "{} {} {} {} {}",
                it.name,
                it.sub,
                it.tags.join(" "),
                it.stack.join(" "),
                it.kw
            );
            let hay_l = format!(
                "{} {} {} {} {} {} {} {}",
                it.name,
                it.sub,
                it.tags.join(" "),
                it.stack.join(" "),
                it.kw,
                it.desc,
                it.cat,
                it.kind
            )
            .to_lowercase();
            Index {
                name_c: chosung(&name_l),
                hay_c: chosung(&core),
                name_l,
                hay_l,
            }
        })
        .collect()
}

static INDEX: OnceLock<Vec<Index>> = OnceLock::new();

fn index() -> &'static Vec<Index> {
    INDEX.get_or_init(build_index)
}

/// True when every character is a compatibility jamo (a chosung-only query).
fn all_jamo(q: &str) -> bool {
    !q.is_empty() && q.chars().all(is_jamo)
}

/// Longest contiguous run of `needle` inside `hay`, as (start, len).
fn best_run(needle: &[char], hay: &[char]) -> Option<(usize, usize)> {
    let n = needle.len();
    if n == 0 || n > hay.len() {
        return None;
    }
    let mut best: Option<(usize, usize)> = None;
    let mut i = 0;
    while i + n <= hay.len() {
        if hay[i..i + n] == *needle {
            let mut j = n;
            while i + j < hay.len() && needle[j % n] == hay[i + j] {
                j += 1;
            }
            if best.map_or(true, |(_, bl)| j > bl) {
                best = Some((i, j));
            }
            i += 1;
        } else {
            i += 1;
        }
    }
    best
}

fn field_hit(hay: &str, token: &str, weight: i32) -> i32 {
    match hay.find(token) {
        Some(0) => weight * 2,
        Some(_) => weight,
        None => 0,
    }
}

fn chosung_hit(hay_c: &str, token: &str, weight: i32) -> i32 {
    let needle: Vec<char> = token.chars().collect();
    let hay: Vec<char> = hay_c.chars().collect();
    if let Some((start, len)) = best_run(&needle, &hay) {
        let tight = len == needle.len();
        let at_start = start == 0;
        return weight * if tight && at_start { 3 } else if tight { 2 } else { 1 };
    }
    0
}

fn score(idx: &Index, token: &str) -> Option<i32> {
    if all_jamo(token) {
        let mut s = chosung_hit(&idx.name_c, token, 34);
        if s == 0 {
            s = chosung_hit(&idx.hay_c, token, 12);
        }
        return if s > 0 { Some(s) } else { None };
    }
    let mut s = field_hit(&idx.name_l, token, 34);
    if s == 0 {
        s = field_hit(&idx.hay_l, token, 12);
    }
    if s > 0 {
        Some(s)
    } else {
        None
    }
}

fn rank_of(list: &[&str], id: &str) -> Option<usize> {
    list.iter().position(|x| *x == id)
}

struct Hit {
    idx: usize,
    score: i32,
    date: &'static str,
}

fn run(q: &str, favs: &[&str], recents: &[&str], sort: u32, cat: &str, fav_only: bool) -> Vec<Hit> {
    let idx_all = index();
    let q = q.trim().to_lowercase();
    let tokens: Vec<&str> = q.split_whitespace().filter(|t| !t.is_empty()).collect();
    let mut hits: Vec<Hit> = Vec::with_capacity(ITEMS.len());

    for (i, it) in ITEMS.iter().enumerate() {
        let mut total = 0i32;
        let mut ok = true;
        for t in &tokens {
            match score(&idx_all[i], t) {
                Some(s) => total += s,
                None => {
                    ok = false;
                    break;
                }
            }
        }
        if !ok {
            continue;
        }
        if !cat.is_empty() && cat != "all" && it.cat != cat {
            continue;
        }
        if fav_only && rank_of(favs, it.id).is_none() {
            continue;
        }
        // an empty query is the browse view: curated order, favourites and
        // recents lifted above it
        if tokens.is_empty() {
            total = 400 - (it.ord as i32) * 4;
        }
        if let Some(p) = rank_of(favs, it.id) {
            total += if tokens.is_empty() { 600 - p as i32 * 10 } else { 26 };
        }
        if let Some(p) = rank_of(recents, it.id) {
            total += if tokens.is_empty() { 220 - p as i32 * 10 } else { 10 };
        }
        // tiny edge for shorter names so an exact short title leads
        let len = it.name.chars().count() as i32;
        if !tokens.is_empty() {
            total += (40 - len).max(0) / 10;
        }
        hits.push(Hit {
            idx: i,
            score: total,
            date: it.date,
        });
    }

    match sort {
        1 => hits.sort_by(|a, b| b.date.cmp(a.date).then(b.score.cmp(&a.score))),
        2 => hits.sort_by(|a, b| {
            b.score
                .cmp(&a.score)
                .then(b.date.cmp(&a.date))
                .then(ITEMS[a.idx].name.cmp(ITEMS[b.idx].name))
        }),
        3 => hits.sort_by(|a, b| ITEMS[a.idx].name.cmp(ITEMS[b.idx].name)),
        _ => hits.sort_by(|a, b| {
            b.score
                .cmp(&a.score)
                .then(b.date.cmp(&a.date))
                .then(ITEMS[a.idx].name.cmp(ITEMS[b.idx].name))
        }),
    }
    // pinned apps (the church set) always sit at the bottom, keeping the
    // order the sort above gave them. Rust's sort is stable, so this second
    // pass only moves them.
    hits.sort_by_key(|h| u8::from(ITEMS[h.idx].pin));
    hits
}

// ---------------------------------------------------------------------------
// boundary helpers
// ---------------------------------------------------------------------------

fn out(buf: String) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(buf.len() + 4);
    v.extend_from_slice(&(buf.len() as u32).to_le_bytes());
    v.extend_from_slice(buf.as_bytes());
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

unsafe fn input<'a>(p: *const u8, len: usize) -> &'a str {
    if p.is_null() || len == 0 {
        return "";
    }
    let s = std::slice::from_raw_parts(p, len);
    std::str::from_utf8(s).unwrap_or("")
}

fn json_escape(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o
}

fn split_signals(s: &str) -> (Vec<&str>, Vec<&str>, &str, bool) {
    let mut favs = Vec::new();
    let mut recents = Vec::new();
    let mut cat = "";
    let mut fav_only = false;
    for part in s.split('|') {
        if let Some(rest) = part.strip_prefix("f:") {
            favs = rest.split(',').filter(|x| !x.is_empty()).collect();
        } else if let Some(rest) = part.strip_prefix("r:") {
            recents = rest.split(',').filter(|x| !x.is_empty()).collect();
        } else if let Some(rest) = part.strip_prefix("c:") {
            cat = rest;
        } else if let Some(rest) = part.strip_prefix("o:") {
            fav_only = rest == "1";
        }
    }
    (favs, recents, cat, fav_only)
}

// ---------------------------------------------------------------------------
// exports
// ---------------------------------------------------------------------------

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

#[no_mangle]
pub extern "C" fn dealloc(p: *mut u8, len: usize) {
    if p.is_null() {
        return;
    }
    unsafe {
        drop(Vec::from_raw_parts(p, 0, len.max(1)));
    }
}

/// `signals` is `f:<id>,<id>|r:<id>,<id>` — favourites and recents from the page.
#[no_mangle]
pub extern "C" fn search(
    q_ptr: *const u8,
    q_len: usize,
    sig_ptr: *const u8,
    sig_len: usize,
    sort: u32,
) -> *mut u8 {
    let q = unsafe { input(q_ptr, q_len) };
    let (favs, recents, cat, fav_only) = split_signals(unsafe { input(sig_ptr, sig_len) });
    let hits = run(q, &favs, &recents, sort, cat, fav_only);
    let mut json = String::with_capacity(hits.len() * 34 + 16);
    json.push_str("{\"n\":");
    json.push_str(&hits.len().to_string());
    json.push_str(",\"hits\":[");
    for (i, h) in hits.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        json.push_str("{\"id\":\"");
        json.push_str(&json_escape(ITEMS[h.idx].id));
        json.push_str("\",\"s\":");
        json.push_str(&h.score.to_string());
        json.push('}');
    }
    json.push_str("]}");
    out(json)
}

#[no_mangle]
pub extern "C" fn stats() -> *mut u8 {
    let idx = index();
    let chars: usize = idx.iter().map(|i| i.hay_l.chars().count()).sum();
    let bytes: usize = idx
        .iter()
        .map(|i| i.hay_l.len() + i.hay_c.len() + i.name_l.len() + i.name_c.len())
        .sum();
    out(format!(
        "{{\"items\":{},\"chars\":{},\"indexBytes\":{},\"cats\":4}}",
        ITEMS.len(),
        chars,
        bytes
    ))
}

/// Chosung of arbitrary text, for the lab inspector.
#[no_mangle]
pub extern "C" fn to_chosung(p: *const u8, len: usize) -> *mut u8 {
    out(chosung(unsafe { input(p, len) }))
}

#[no_mangle]
pub extern "C" fn count(p: *const u8, len: usize) -> u32 {
    unsafe { input(p, len) }.chars().count() as u32
}

/// FNV-1a over the text, run `iters` times. Returns the checksum so the page
/// can prove the loop really executed while timing it.
#[no_mangle]
pub extern "C" fn bench(p: *const u8, len: usize, iters: u32) -> u32 {
    let bytes = unsafe { input(p, len) }.as_bytes();
    let mut hash: u32 = 0x811c_9dc5;
    if bytes.is_empty() {
        return 0;
    }
    for _ in 0..iters {
        for b in bytes {
            hash ^= *b as u32;
            hash = hash.wrapping_mul(0x0100_0193);
        }
    }
    hash
}

/// Same query `iters` times through the real ranking path.
#[no_mangle]
pub extern "C" fn bench_search(
    q_ptr: *const u8,
    q_len: usize,
    sig_ptr: *const u8,
    sig_len: usize,
    iters: u32,
) -> u32 {
    let q = unsafe { input(q_ptr, q_len) };
    let (favs, recents, cat, fav_only) = split_signals(unsafe { input(sig_ptr, sig_len) });
    let mut acc: u32 = 0;
    for _ in 0..iters.max(1) {
        let hits = run(q, &favs, &recents, 0, cat, fav_only);
        acc = acc.wrapping_add(hits.len() as u32);
        if let Some(h) = hits.first() {
            acc = acc.wrapping_add(h.score as u32);
        }
    }
    acc
}
