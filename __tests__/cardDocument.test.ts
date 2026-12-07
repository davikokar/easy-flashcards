import {
  CARD_PAGE_SCRIPT,
  CardTheme,
  IMAGE_VIEWER_CONTENT_SECURITY_POLICY,
  IMAGE_VIEWER_MAX_SCALE,
  MAX_FACE_DATA_URI_CHARS,
  SANITISER_REMOVED_ATTRIBUTES,
  SANITISER_REMOVED_TAGS,
  buildBaseCss,
  buildCardDocument,
  buildContentSecurityPolicy,
  buildDeckStyle,
  buildFacesPayload,
  buildImageViewerDocument,
  faceImageUris,
  imageMimeType,
  indexDeckFiles,
  parseHeightMessage,
  serializeForScript,
  textZoomForFontScale,
} from '../src/utils/cardDocument';
import { MAX_SVG_BYTES } from '../src/utils/deckPackage';
import { utf8Encode } from '../src/utils/zipArchive';

const theme: CardTheme = {
  textColor: '#f2f4f8',
  mutedTextColor: '#9aa4b2',
  codeBackground: '#232833',
  markBackground: '#ffb020',
  markTextColor: '#121212',
  fontSize: 20,
  lineHeight: 28,
};

const NONCE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
// Joined so the no-script-url lint rule does not see a literal.
const SCRIPT_URL = 'javascript' + ':alert(1)';

function textFile(path: string, text: string) {
  return { path, bytes: utf8Encode(text) };
}

function binaryFile(path: string, ...bytes: number[]) {
  return { path, bytes: new Uint8Array(bytes) };
}

function page(html: string, files = [binaryFile('images/a.png', 1, 2, 3)]): string {
  const index = indexDeckFiles(files);
  return buildCardDocument({
    payload: buildFacesPayload([html], index),
    deckStyle: buildDeckStyle(index),
    theme,
    nonce: NONCE,
  });
}

describe('imageMimeType', () => {
  it('names the type of each image extension', () => {
    expect(imageMimeType('a.svg')).toBe('image/svg+xml');
    expect(imageMimeType('a.png')).toBe('image/png');
    expect(imageMimeType('a.jpg')).toBe('image/jpeg');
    expect(imageMimeType('a.jpeg')).toBe('image/jpeg');
  });

  it('ignores the case of the extension', () => {
    expect(imageMimeType('images/Flag.SVG')).toBe('image/svg+xml');
    expect(imageMimeType('images/Photo.JpG')).toBe('image/jpeg');
  });

  it('returns null for a file that is not an image', () => {
    expect(imageMimeType('site.css')).toBeNull();
    expect(imageMimeType('deck.json')).toBeNull();
    expect(imageMimeType('README')).toBeNull();
    expect(imageMimeType('font.woff')).toBeNull();
  });
});

describe('buildDeckStyle', () => {
  it('joins the css files in path order, not archive order', () => {
    const index = indexDeckFiles([
      textFile('css/b.css', '.b{}'),
      textFile('z.css', '.z{}'),
      textFile('a.css', '.a{}'),
    ]);

    expect(buildDeckStyle(index)).toBe('.a{}\n.b{}\n.z{}');
  });

  it('is empty for a deck without css', () => {
    expect(buildDeckStyle(indexDeckFiles([binaryFile('images/a.png', 1)]))).toBe('');
  });

  it('turns a url that resolves to a stored image into a data uri', () => {
    const index = indexDeckFiles([
      textFile('site.css', '.a { background: url(images/a.png) no-repeat }'),
      binaryFile('images/a.png', 1, 2, 3),
    ]);

    expect(buildDeckStyle(index)).toBe(
      '.a { background: url("data:image/png;base64,AQID") no-repeat }',
    );
  });

  it('resolves a url against the folder of its css file', () => {
    const index = indexDeckFiles([
      textFile('css/site.css', '.a { background: url("../images/a.svg") }'),
      binaryFile('images/a.svg', 1, 2, 3),
    ]);

    expect(buildDeckStyle(index)).toBe('.a { background: url("data:image/svg+xml;base64,AQID") }');
  });

  it('reads quoted and unquoted urls', () => {
    const index = indexDeckFiles([
      textFile('s.css', ".a{background:url('a.png')} .b{background:url( \"a.png\" )}"),
      binaryFile('a.png', 1, 2, 3),
    ]);

    expect(buildDeckStyle(index)).toBe(
      '.a{background:url("data:image/png;base64,AQID")} .b{background:url("data:image/png;base64,AQID")}',
    );
  });

  it('removes a url to a missing file', () => {
    const index = indexDeckFiles([textFile('s.css', '.a{background:url(images/missing.png)}')]);

    expect(buildDeckStyle(index)).toBe('.a{background:none}');
  });

  it('removes a url that is not a deck file', () => {
    const css = [
      '.a{background:url(http://example.com/x.png)}',
      '.b{background:url(//example.com/x.png)}',
      '.c{background:url(/abs.png)}',
      '.d{background:url(data:image/png;base64,AAAA)}',
      '.e{background:url(../../outside.png)}',
    ].join('\n');

    const style = buildDeckStyle(indexDeckFiles([textFile('s.css', css)]));

    expect(style).not.toContain('url(');
    expect(style).not.toContain('example.com');
    expect(style).not.toContain('AAAA');
  });

  it('removes a url to a file that is not an image', () => {
    const index = indexDeckFiles([
      textFile('s.css', '.a{background:url(other.css)}'),
      textFile('other.css', '.x{}'),
    ]);

    expect(buildDeckStyle(index)).toBe('.x{}\n.a{background:none}');
  });

  it('removes an svg over the size cap', () => {
    const index = indexDeckFiles([
      textFile('s.css', '.a{background:url(big.svg)}'),
      { path: 'big.svg', bytes: new Uint8Array(MAX_SVG_BYTES + 1) },
    ]);

    expect(buildDeckStyle(index)).toBe('.a{background:none}');
  });

  it('removes every import', () => {
    const css = '@import url("https://example.com/a.css");\n@import "b.css";\n.a{color:red}';

    const style = buildDeckStyle(indexDeckFiles([textFile('s.css', css)]));

    expect(style).not.toContain('@import');
    expect(style).not.toContain('example.com');
    expect(style).toContain('.a{color:red}');
  });

  it('drops comments, and a url inside one', () => {
    const index = indexDeckFiles([
      textFile('s.css', '/* url(a.png) */ .a{color:red}'),
      binaryFile('a.png', 1, 2, 3),
    ]);

    expect(buildDeckStyle(index)).toBe(' .a{color:red}');
  });

  it('cannot end the style element it is written into', () => {
    const index = indexDeckFiles([textFile('s.css', '.a{content:"</style><script>x()</script>"}')]);

    expect(buildDeckStyle(index)).not.toMatch(/<\/style/i);
  });

  it('drops a byte order mark', () => {
    const index = indexDeckFiles([textFile('s.css', '\uFEFF.a{}')]);

    expect(buildDeckStyle(index)).toBe('.a{}');
  });

  it('stops embedding once the budget is spent', () => {
    const big = new Uint8Array(3 * 1048576);
    const index = indexDeckFiles([
      textFile('s.css', '.a{background:url(big.png)} .b{background:url(big.png)} .c{background:url(big.png)}'),
      { path: 'big.png', bytes: big },
    ]);

    const style = buildDeckStyle(index);

    // 3 MiB of bytes is 4 MiB of base64 characters, so a second copy would pass the 8 MiB cap.
    expect(style.match(/url\("data:image\/png;base64,/g)).toHaveLength(1);
    expect(style.match(/background:none/g)).toHaveLength(2);
  });
});

describe('buildFacesPayload', () => {
  it('maps a referenced image to its data uri and leaves the html alone', () => {
    const index = indexDeckFiles([binaryFile('images/fr.svg', 1, 2, 3)]);
    const html = "<img src='images/fr.svg' width='90%' />";

    const payload = buildFacesPayload([html], index);

    expect(payload).toEqual({
      faces: [{ html, images: { 'images/fr.svg': 'data:image/svg+xml;base64,AQID' } }],
      active: 0,
    });
  });

  it('carries a repeated image once', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1, 2, 3)]);
    const html = '<img src="a.png"><img src="a.png"><img src="a.png">';

    const [face] = buildFacesPayload([html], index).faces;

    expect(Object.keys(face.images)).toEqual(['a.png']);
  });

  it('resolves a reference with a query, an escape or a dot segment', () => {
    const index = indexDeckFiles([binaryFile('images/my flag.png', 1, 2, 3)]);
    const html = '<img src="./images/my%20flag.png?v=2">';

    const [face] = buildFacesPayload([html], index).faces;

    expect(face.images).toEqual({ './images/my%20flag.png?v=2': 'data:image/png;base64,AQID' });
  });

  it('leaves out a missing file', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1)]);

    const [face] = buildFacesPayload(['<img src="b.png">'], index).faces;

    expect(face.images).toEqual({});
  });

  it('leaves out a reference that is not a deck file', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1)]);
    const html = '<img src="http://example.com/a.png"><img src="data:image/png;base64,AAAA"><img src="/a.png">';

    const [face] = buildFacesPayload([html], index).faces;

    expect(face.images).toEqual({});
  });

  it('leaves out a file that is not an image', () => {
    const index = indexDeckFiles([textFile('site.css', '.a{}')]);

    const [face] = buildFacesPayload(['<img src="site.css">'], index).faces;

    expect(face.images).toEqual({});
  });

  it('reads the url of a style attribute', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1, 2, 3)]);

    const [face] = buildFacesPayload(['<div style="background:url(a.png)">x</div>'], index).faces;

    expect(Object.keys(face.images)).toEqual(['a.png']);
  });

  it('builds both faces, each with its own images', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1), binaryFile('b.png', 2)]);

    const payload = buildFacesPayload(['<img src="a.png">', '<img src="b.png">'], index, 1);

    expect(payload.active).toBe(1);
    expect(payload.faces.map(face => Object.keys(face.images))).toEqual([['a.png'], ['b.png']]);
  });

  it('keeps the active face inside the faces', () => {
    const index = indexDeckFiles([]);

    expect(buildFacesPayload(['a'], index, 5).active).toBe(0);
    expect(buildFacesPayload(['a', 'b'], index, 5).active).toBe(1);
    expect(buildFacesPayload(['a', 'b'], index, -1).active).toBe(0);
    expect(buildFacesPayload(['a', 'b'], index, 0.5).active).toBe(0);
  });

  it('makes each data uri once per file', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1, 2, 3)]);

    buildFacesPayload(['<img src="a.png">'], index);

    expect(index.dataUriByPath.get('a.png')).toBe('data:image/png;base64,AQID');
  });

  it('stops carrying images once the budget is spent', () => {
    const index = indexDeckFiles([{ path: 'big.png', bytes: new Uint8Array(3 * 1048576) }]);
    // Distinct spellings of one file each cost their own characters.
    const html = ['big.png', './big.png', 'x/../big.png'].map(src => `<img src="${src}">`).join('');

    const [face] = buildFacesPayload([html], index).faces;

    expect(Object.keys(face.images)).toHaveLength(1);
    expect(MAX_FACE_DATA_URI_CHARS).toBe(8 * 1048576);
  });
});

describe('faceImageUris', () => {
  const PNG = 'data:image/png;base64,AQID';
  const SVG = 'data:image/svg+xml;base64,AQID';

  type TestFile = { path: string; bytes: Uint8Array };

  function faceOf(html: string, files: TestFile[] = [binaryFile('a.png', 1, 2, 3)], face = 0): string[] {
    const payload = buildFacesPayload([html, html], indexDeckFiles(files), face);
    return faceImageUris(payload.faces[face]);
  }

  it('lists the data uri of an img src', () => {
    expect(faceOf('<img src="a.png">')).toEqual([PNG]);
  });

  it('lists the data uri of an svg image href', () => {
    const files = [binaryFile('a.svg', 1, 2, 3)];

    expect(faceOf('<svg><image href="a.svg"/></svg>', files)).toEqual([SVG]);
    expect(faceOf('<svg><image xlink:href="a.svg"/></svg>', files)).toEqual([SVG]);
  });

  it('lists the images of a style attribute, as the page receives them', () => {
    expect(faceOf('<div style="background:url(a.png)">x</div>')).toEqual([PNG]);
  });

  it('lists each image once, whatever the spelling of its reference', () => {
    const html = '<img src="a.png"><img src="./a.png"><img src="a.png?v=2"><img src="a.png">';

    expect(faceOf(html)).toEqual([PNG]);
  });

  it('keeps the order in which the face first refers to the images', () => {
    const files = [binaryFile('a.png', 1), binaryFile('b.png', 2), binaryFile('c.jpg', 3)];
    const html = '<img src="c.jpg"><img src="a.png"><img src="c.jpg"><img src="b.png">';

    expect(faceOf(html, files)).toEqual([
      'data:image/jpeg;base64,Aw==',
      'data:image/png;base64,AQ==',
      'data:image/png;base64,Ag==',
    ]);
  });

  it('is empty for a face with no image', () => {
    expect(faceOf('plain <b>text</b>')).toEqual([]);
    expect(faceOf('')).toEqual([]);
  });

  it('leaves out a missing file, a file that is not an image and a reference that is not a deck file', () => {
    const files = [textFile('site.css', '.a{}')];
    const html =
      '<img src="gone.png"><img src="site.css"><img src="http://example.com/a.png"><img src="data:image/png;base64,AAAA">';

    expect(faceOf(html, files)).toEqual([]);
  });

  it('leaves out an svg over its size cap', () => {
    const files = [{ path: 'big.svg', bytes: new Uint8Array(MAX_SVG_BYTES + 1) }];

    expect(faceOf('<img src="big.svg">', files)).toEqual([]);
  });

  it('leaves out an image the face budget cannot take', () => {
    const files = [{ path: 'big.png', bytes: new Uint8Array(3 * 1048576) }];
    // Each distinct spelling costs its own characters; the third does not fit.
    const html = ['big.png', './big.png', 'x/../big.png'].map(src => `<img src="${src}">`).join('');

    expect(faceOf(html, files)).toEqual(['data:image/png;base64,' + 'AAAA'.repeat(1048576)]);
  });

  it('leaves out an image that only the deck CSS refers to', () => {
    const files = [binaryFile('a.png', 1, 2, 3), textFile('site.css', '.card { background: url(a.png) }')];

    expect(faceOf('<b>text</b>', files)).toEqual([]);
  });

  it('gives each face its own images', () => {
    const files = [binaryFile('a.png', 1), binaryFile('b.png', 2)];
    const payload = buildFacesPayload(['<img src="a.png">', '<img src="b.png">'], indexDeckFiles(files));

    expect(faceImageUris(payload.faces[0])).toEqual(['data:image/png;base64,AQ==']);
    expect(faceImageUris(payload.faces[1])).toEqual(['data:image/png;base64,Ag==']);
  });

  it('is empty for no face', () => {
    expect(faceImageUris(undefined)).toEqual([]);
  });

  it('only lists what the viewer would show', () => {
    expect(
      faceImageUris({
        html: '<img src="x"><img src="y"><img src="z"><img src="not-in-payload">',
        images: { x: SCRIPT_URL, y: PNG, z: 'data:text/html;base64,AA==' },
      }),
    ).toEqual([PNG]);
  });

  it('ignores a payload image the face html does not refer to', () => {
    expect(faceImageUris({ html: 'text', images: { 'a.png': PNG } })).toEqual([]);
    expect(faceImageUris({ html: '<img src="constructor">', images: {} })).toEqual([]);
  });

  describe('references in elements the page removes', () => {
    const removed = [
      ['a style element', '<style>.x { background: url(a.png) }</style>'],
      ['a link', '<link rel="icon" href="a.png">'],
      ['a video src', '<video src="a.png"></video>'],
      ['an audio src', '<audio src="a.png"></audio>'],
      ['a source src', '<source src="a.png">'],
      ['an iframe src', '<iframe src="a.png"></iframe>'],
      ['an embed src', '<embed src="a.png">'],
      ['an input src', '<input type="image" src="a.png">'],
      ['a script src', '<script src="a.png"></script>'],
      ['a style attribute on a removed element', '<video style="background:url(a.png)"></video>'],
    ];

    it.each(removed)('leaves out %s', (_name, html) => {
      // The payload still carries the image, so the page can load it.
      const payload = buildFacesPayload([html], indexDeckFiles([binaryFile('a.png', 1, 2, 3)]));
      expect(payload.faces[0].images['a.png']).toBe(PNG);

      expect(faceImageUris(payload.faces[0])).toEqual([]);
    });

    it('still lists a real img beside them', () => {
      const html = '<style>p { background: url(a.png) }</style><video src="a.png"></video><img src="a.png">';

      expect(faceOf(html)).toEqual([PNG]);
    });

    it('keeps order and de-duplication when removed elements sit between the images', () => {
      const files = [binaryFile('a.png', 1), binaryFile('b.png', 2), binaryFile('c.jpg', 3)];
      const html =
        '<link href="a.png"><img src="c.jpg"><video src="b.png"></video><img src="a.png">' +
        '<img src="c.jpg"><style>p { background: url(b.png) }</style><img src="b.png">';

      expect(faceOf(html, files)).toEqual([
        'data:image/jpeg;base64,Aw==',
        'data:image/png;base64,AQ==',
        'data:image/png;base64,Ag==',
      ]);
    });

    it('is case-insensitive about the removed tag', () => {
      expect(faceOf('<VIDEO SRC="a.png"></VIDEO>')).toEqual([]);
    });
  });
});

describe('buildImageViewerDocument', () => {
  const PNG = 'data:image/png;base64,AQID';
  const SVG = 'data:image/svg+xml;base64,AQID';
  const JPEG = 'data:image/jpeg;base64,AQID';
  const BACKGROUND = '#0f1115';

  it('builds no page for no image', () => {
    expect(buildImageViewerDocument([], BACKGROUND)).toBeNull();
  });

  it('builds no page when no image is valid', () => {
    expect(buildImageViewerDocument(['http://example.com/a.png', 'nonsense'], BACKGROUND)).toBeNull();
  });

  it('has the policy of a face minus script-src, and no script anywhere', () => {
    const html = buildImageViewerDocument([PNG, SVG, JPEG], BACKGROUND) as string;

    expect(IMAGE_VIEWER_CONTENT_SECURITY_POLICY).toBe(
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    );
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="${IMAGE_VIEWER_CONTENT_SECURITY_POLICY}">`,
    );
    expect(html).not.toContain('script-src');
    expect(html).not.toMatch(/script/i);
    expect(html).not.toMatch(/<(?:iframe|object|embed|link|form)/i);
  });

  it('puts the policy before anything it governs', () => {
    const html = buildImageViewerDocument([PNG], BACKGROUND) as string;

    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style>'));
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<img'));
  });

  it('lets the user zoom', () => {
    const html = buildImageViewerDocument([PNG], BACKGROUND) as string;

    expect(IMAGE_VIEWER_MAX_SCALE).toBeGreaterThan(1);
    expect(html).toContain('width=device-width');
    expect(html).toContain('user-scalable=yes');
    expect(html).toContain(`maximum-scale=${IMAGE_VIEWER_MAX_SCALE}`);
    expect(html).not.toContain('user-scalable=no');
  });

  it('stacks the images in order, each fitting the width', () => {
    const html = buildImageViewerDocument([SVG, PNG, JPEG], BACKGROUND) as string;

    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html.indexOf(SVG)).toBeLessThan(html.indexOf(PNG));
    expect(html.indexOf(PNG)).toBeLessThan(html.indexOf(JPEG));
    expect(html).toContain('max-width: 100%; height: auto');
    expect(html).toContain(`background: ${BACKGROUND}`);
  });

  it('paints the page with the colour it is given', () => {
    const html = buildImageViewerDocument([PNG], 'rgba(10, 20, 30, 0.5)') as string;

    expect(html).toContain('background: rgba(10, 20, 30, 0.5);');
    expect(html).not.toContain(BACKGROUND);
  });

  it('rejects a background that could leave the stylesheet', () => {
    const unsafe = [
      '#000; } img { display: none',
      'red; background-image: url(http://example.com/a.png)',
      '</style><b>',
      'url("a.png")x;',
      '',
    ];

    for (const value of unsafe) {
      expect(() => buildImageViewerDocument([PNG], value)).toThrow(RangeError);
    }
  });

  it('shows a repeated image once', () => {
    const html = buildImageViewerDocument([PNG, PNG], BACKGROUND) as string;

    expect(html.match(/<img /g)).toHaveLength(1);
  });

  it('emits only base64 data uris of svg, png and jpeg', () => {
    const bad = [
      'data:image/gif;base64,AQID',
      'data:image/webp;base64,AQID',
      'data:text/html;base64,AQID',
      'data:image/png,AQID',
      'data:image/png;base64,AQ"onerror="x',
      'data:image/png;base64,AQ ID',
      'DATA:image/png;base64,AQID',
      ' data:image/png;base64,AQID',
      SCRIPT_URL,
      'images/a.png',
      '',
    ];

    const html = buildImageViewerDocument([...bad, PNG], BACKGROUND) as string;

    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain(`<img src="${PNG}" alt="">`);
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('gif');
    expect(html).not.toContain('javascript');
  });

  it('keeps the characters of a real base64 payload', () => {
    const uri = 'data:image/png;base64,+/Az09az+/==';

    expect(buildImageViewerDocument([uri], BACKGROUND)).toContain(`src="${uri}"`);
  });

  it('shows what a face offers: both are built from the same payload', () => {
    const index = indexDeckFiles([binaryFile('a.png', 1, 2, 3), binaryFile('b.svg', 4, 5, 6)]);
    const payload = buildFacesPayload(['<img src="a.png"><svg><image href="b.svg"/></svg>', 'text'], index);

    const front = buildImageViewerDocument(faceImageUris(payload.faces[0]), BACKGROUND) as string;

    expect(front.match(/<img /g)).toHaveLength(2);
    expect(buildImageViewerDocument(faceImageUris(payload.faces[1]), BACKGROUND)).toBeNull();
  });
});

describe('serializeForScript', () => {
  it('escapes what could close or break an inline script', () => {
    const text = '</script><!-- <b> & \u2028 \u2029';

    const json = serializeForScript({ html: text });

    expect(json).not.toMatch(/[<>&\u2028\u2029]/);
    expect(json).toContain('\\u003c/script\\u003e');
    expect(json).toContain('\\u2028');
    expect(json).toContain('\\u2029');
  });

  it('round trips through JSON.parse', () => {
    const value = { html: '</script><b class="a">\u2028"quoted"\\</b>', n: [1, 2] };

    expect(JSON.parse(serializeForScript(value))).toEqual(value);
  });
});

describe('buildContentSecurityPolicy', () => {
  it('allows nothing but data images, inline styles and the nonce script', () => {
    expect(buildContentSecurityPolicy(NONCE)).toBe(
      `default-src 'none'; script-src 'nonce-${NONCE}'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`,
    );
  });
});

describe('buildBaseCss', () => {
  it('takes colours and sizes from the theme', () => {
    const css = buildBaseCss(theme);

    expect(css).toContain('color: #f2f4f8');
    expect(css).toContain('font-size: 20px');
    expect(css).toContain('line-height: 28px');
    expect(css).toContain('text-align: center');
    expect(css).toContain('background: transparent');
    expect(css).toContain('img { max-width: 100%; height: auto; }');
  });

  it('refuses a theme value that is not a plain css value', () => {
    expect(() => buildBaseCss({ ...theme, textColor: 'red; } body { x: y' })).toThrow(RangeError);
    expect(() => buildBaseCss({ ...theme, markBackground: '</style>' })).toThrow(RangeError);
    expect(() => buildBaseCss({ ...theme, fontSize: 0 })).toThrow(RangeError);
    expect(() => buildBaseCss({ ...theme, lineHeight: Number.NaN })).toThrow(RangeError);
  });
});

describe('buildCardDocument', () => {
  it('starts the head with the content security policy', () => {
    const html = page('hello');

    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));

    expect(head.startsWith(`<head>\n<meta http-equiv="Content-Security-Policy" content="`)).toBe(true);
    expect(head).toContain(buildContentSecurityPolicy(NONCE));
  });

  it('puts the policy before every style and script', () => {
    const html = page('hello');

    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style>'));
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
  });

  it('gives the one script the nonce of the policy', () => {
    const html = page('hello');

    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain(`<script nonce="${NONCE}">`);
    expect(html).toContain(`script-src 'nonce-${NONCE}'`);
  });

  it('puts the base css before the deck css', () => {
    const index = indexDeckFiles([textFile('site.css', '.deck-rule{color:red}')]);

    const html = buildCardDocument({
      payload: buildFacesPayload(['x'], index),
      deckStyle: buildDeckStyle(index),
      theme,
      nonce: NONCE,
    });

    expect(html.indexOf('font-size: 20px')).toBeGreaterThan(-1);
    expect(html.indexOf('font-size: 20px')).toBeLessThan(html.indexOf('.deck-rule'));
  });

  it('never writes the card html as markup', () => {
    const html = page('<b>HELLO</b></script><script>alert(1)</script><img src=x onerror=alert(2)>');

    expect(html).not.toContain('<b>HELLO');
    expect(html).not.toContain('alert(1)</script>');
    expect(html).not.toContain('<img');
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).toContain('\\u003cb\\u003eHELLO');
  });

  it('carries the card html in a payload the page can read back', () => {
    const text = '<i>é "quoted" \\ </i>\u2028';
    const html = page(text);

    const call = html.slice(html.indexOf(CARD_PAGE_SCRIPT) + CARD_PAGE_SCRIPT.length);
    const payload = JSON.parse(call.slice(1, call.indexOf(');</script>')));

    expect(payload.faces[0].html).toBe(text);
  });

  it('carries the data uri of a referenced image', () => {
    expect(page('<img src="images/a.png">')).toContain('data:image/png;base64,AQID');
  });

  it('does not carry a file the face does not refer to', () => {
    expect(page('no image here')).not.toContain('AQID');
  });

  it('calls the script with the payload as its only input', () => {
    const html = page('x');

    expect(html).toContain('<div id="card"></div>');
    expect(html.indexOf(CARD_PAGE_SCRIPT)).toBeGreaterThan(-1);
    expect(html.match(/\);<\/script>/g)).toHaveLength(1);
  });

  it('refuses a nonce that could break out of an attribute', () => {
    const build = (nonce: string) =>
      buildCardDocument({ payload: { faces: [], active: 0 }, deckStyle: '', theme, nonce });

    expect(() => build('short')).toThrow(RangeError);
    expect(() => build(`${NONCE}" onload="x`)).toThrow(RangeError);
    expect(() => build(`${NONCE}'; script-src *`)).toThrow(RangeError);
  });
});

describe('parseHeightMessage', () => {
  it('reads a finite positive number', () => {
    expect(parseHeightMessage('312')).toBe(312);
    expect(parseHeightMessage('87.5')).toBe(87.5);
  });

  it('ignores anything else', () => {
    for (const data of ['', ' ', '0', '-5', 'NaN', 'Infinity', 'abc', '12px', '{"height":5}']) {
      expect(parseHeightMessage(data)).toBeNull();
    }
  });
});

describe('textZoomForFontScale', () => {
  it('is the font scale as a percentage', () => {
    expect(textZoomForFontScale(1)).toBe(100);
    expect(textZoomForFontScale(1.3)).toBe(130);
    expect(textZoomForFontScale(0.85)).toBe(85);
  });

  it('stays within bounds and falls back to 100 for nonsense', () => {
    expect(textZoomForFontScale(0.1)).toBe(50);
    expect(textZoomForFontScale(10)).toBe(300);
    expect(textZoomForFontScale(0)).toBe(100);
    expect(textZoomForFontScale(Number.NaN)).toBe(100);
    expect(textZoomForFontScale(Number.POSITIVE_INFINITY)).toBe(100);
  });
});

describe('the sanitiser lists', () => {
  it('remove what ADR-0024 names, in lower case', () => {
    for (const tag of ['script', 'style', 'link', 'meta', 'base', 'title', 'iframe', 'frame']) {
      expect(SANITISER_REMOVED_TAGS).toContain(tag);
    }
    for (const tag of ['object', 'embed', 'form', 'audio', 'video', 'source']) {
      expect(SANITISER_REMOVED_TAGS).toContain(tag);
    }
    expect(SANITISER_REMOVED_TAGS.every(tag => tag === tag.toLowerCase())).toBe(true);
    expect(SANITISER_REMOVED_ATTRIBUTES).toContain('srcset');
  });

  it('are the lists the page script uses', () => {
    expect(CARD_PAGE_SCRIPT).toContain(JSON.stringify(SANITISER_REMOVED_TAGS));
    expect(CARD_PAGE_SCRIPT).toContain(JSON.stringify(SANITISER_REMOVED_ATTRIBUTES));
  });
});

describe('CARD_PAGE_SCRIPT', () => {
  it('is valid script text that cannot end its own element', () => {
    // Parses without running: it would need a DOM.
    // eslint-disable-next-line no-new-func
    expect(() => new Function(CARD_PAGE_SCRIPT)).not.toThrow();
    expect(CARD_PAGE_SCRIPT).not.toMatch(/<\/script/i);
    expect(CARD_PAGE_SCRIPT).not.toContain('${');
  });

  it('takes its payload as an argument and reports the height', () => {
    expect(CARD_PAGE_SCRIPT.startsWith('(function (initial) {')).toBe(true);
    expect(CARD_PAGE_SCRIPT).toContain('postMessage(String(height))');
  });

  it('listens for no message and exports no entry point', () => {
    expect(CARD_PAGE_SCRIPT).not.toMatch(/addEventListener\(\s*['"]message['"]/);
    expect(CARD_PAGE_SCRIPT).not.toContain('window.renderCard');
  });
});
