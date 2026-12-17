// Bidirectional case-, accent-, and Greeklish-insensitive search matching.

const GREEK_TO_ORTHO_LATIN: Record<string, string> = {
  α: 'a',
  β: 'v',
  γ: 'g',
  δ: 'd',
  ε: 'e',
  ζ: 'z',
  η: 'i',
  θ: 'th',
  ι: 'i',
  κ: 'k',
  λ: 'l',
  μ: 'm',
  ν: 'n',
  ξ: 'ks',
  ο: 'o',
  π: 'p',
  ρ: 'r',
  σ: 's',
  ς: 's',
  τ: 't',
  υ: 'y',
  φ: 'f',
  χ: 'ch',
  ψ: 'ps',
  ω: 'o',
};

const GREEK_TO_ALT_LATIN: Record<string, string> = {
  ...GREEK_TO_ORTHO_LATIN,
  η: 'h',
  ξ: 'x',
  υ: 'i',
  χ: 'x',
  ω: 'w',
};

function stripAccentsAndLower(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ς/g, 'σ');
}

function replaceVisualGreeklishNumbers(token: string): string {
  // Only convert visual number substitutions (8->th, 4->ps, 3->ks) inside tokens that also contain letters,
  // so standalone prices/quantities like "1.38€" or "(3)" are left intact in base matching.
  if (!/[a-zα-ω]/.test(token)) return token;
  return token.replace(/8/g, 'th').replace(/4/g, 'ps').replace(/3/g, 'ks');
}

function transliterateGreekToLatin(
  baseText: string,
  table: Record<string, string>,
  altDiphthongs: boolean
): string {
  let out = baseText;
  // Digraphs first
  out = out
    .replace(/ου/g, 'ou')
    .replace(/αυ/g, altDiphthongs ? 'au' : 'av')
    .replace(/ευ/g, altDiphthongs ? 'eu' : 'ev')
    .replace(/οι/g, 'oi')
    .replace(/ει/g, 'ei')
    .replace(/υι/g, 'yi')
    .replace(/αι/g, 'ai')
    .replace(/μπ/g, 'mp')
    .replace(/ντ/g, 'nt')
    .replace(/γκ/g, 'gk')
    .replace(/γγ/g, 'gg')
    .replace(/τσ/g, 'ts')
    .replace(/τζ/g, 'tz');

  let result = '';
  for (const ch of out) {
    result += table[ch] ?? ch;
  }
  return result;
}

function toPhoneticCanonical(baseText: string, xAsKs: boolean): string {
  let s = baseText;

  // 1. Digraphs & multi-character clusters (both Greek & Greeklish)
  s = s
    .replace(/ου|ou/g, 'u')
    .replace(/αυ|av|af|ay|au/g, 'av')
    .replace(/ευ|ev|ef|ey|eu/g, 'ev')
    .replace(/οι|ει|υι|oi|ei|yi/g, 'i')
    .replace(/αι|ai/g, 'e')
    .replace(/μπ|mp/g, 'b')
    .replace(/ντ|nt/g, 'd')
    .replace(/γκ|γγ|gk|gg/g, 'g')
    .replace(/τσ|ts/g, 'ts')
    .replace(/τζ|tz/g, 'tz')
    .replace(/θ|th/g, 'T')
    .replace(/ψ|ps/g, 'ps')
    .replace(/ξ|ks/g, 'ks')
    .replace(/χ|ch/g, 'X')
    .replace(/φ|ph/g, 'f');

  // 2. Ambiguous 'x' in Greeklish ('ch' in xymos vs 'ks' in xiroi)
  s = s.replace(/x/g, xAsKs ? 'ks' : 'X');

  // 3. Single letters (Greek + Latin equivalents)
  const singleMap: Record<string, string> = {
    α: 'a',
    a: 'a',
    β: 'v',
    v: 'v',
    γ: 'g',
    g: 'g',
    δ: 'd',
    d: 'd',
    ε: 'e',
    e: 'e',
    ζ: 'z',
    z: 'z',
    η: 'i',
    ι: 'i',
    υ: 'i',
    i: 'i',
    y: 'i',
    h: 'i',
    κ: 'k',
    k: 'k',
    c: 'k',
    λ: 'l',
    l: 'l',
    μ: 'm',
    m: 'm',
    ν: 'n',
    n: 'n',
    ο: 'o',
    ω: 'o',
    o: 'o',
    w: 'o',
    π: 'p',
    p: 'p',
    ρ: 'r',
    r: 'r',
    σ: 's',
    ς: 's',
    s: 's',
    τ: 't',
    t: 't',
    φ: 'f',
    f: 'f',
    b: 'b',
    u: 'u',
  };

  let mapped = '';
  for (const ch of s) {
    mapped += singleMap[ch] ?? ch;
  }

  // Collapse repeated letters so e.g. "thalasa" matches "θάλασσα"
  return mapped.replace(/(.)\1+/g, '$1');
}

function getSearchForms(text: string): string[] {
  const base = stripAccentsAndLower(text);
  const withVisualNums = base
    .split(/(\s+)/)
    .map((part) => (/\s+/.test(part) ? part : replaceVisualGreeklishNumbers(part)))
    .join('');

  const forms = new Set<string>([base]);

  for (const source of [base, withVisualNums]) {
    forms.add(source);
    forms.add(transliterateGreekToLatin(source, GREEK_TO_ORTHO_LATIN, false));
    forms.add(transliterateGreekToLatin(source, GREEK_TO_ALT_LATIN, true));
    forms.add(toPhoneticCanonical(source, false));
    forms.add(toPhoneticCanonical(source, true));
  }

  return Array.from(forms);
}

export function matchesSearchQuery(text: string, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const targetForms = getSearchForms(text);
  const queryTokens = trimmed.split(/\s+/).filter(Boolean);

  return queryTokens.every((token) => {
    const tokenForms = getSearchForms(token);
    return tokenForms.some((qf) => targetForms.some((tf) => tf.includes(qf)));
  });
}
