import { decodeEntities, htmlToPlainText, imageAltText, parseHtml } from '../src/utils/html';

describe('parseHtml', () => {
  it('parses nested inline tags', () => {
    expect(parseHtml('a <b>bold <i>both</i></b>')).toEqual([
      { type: 'text', text: 'a ' },
      {
        type: 'element',
        tag: 'b',
        attrs: {},
        children: [
          { type: 'text', text: 'bold ' },
          { type: 'element', tag: 'i', attrs: {}, children: [{ type: 'text', text: 'both' }] },
        ],
      },
    ]);
  });

  it('treats br as a void element', () => {
    const nodes = parseHtml('line<br />next');
    expect(nodes).toHaveLength(3);
    expect(nodes[1]).toEqual({ type: 'element', tag: 'br', attrs: {}, children: [] });
  });

  it('reads attributes', () => {
    expect(parseHtml('<font color="red">x</font>')[0]).toMatchObject({
      tag: 'font',
      attrs: { color: 'red' },
    });
  });

  it('tolerates unclosed tags', () => {
    expect(() => parseHtml('<b>unclosed')).not.toThrow();
    expect(parseHtml('<b>unclosed')[0]).toMatchObject({ tag: 'b' });
  });

  it('ignores stray closing tags', () => {
    expect(parseHtml('text</b>')).toEqual([{ type: 'text', text: 'text' }]);
  });

  it('closes an unclosed li when the next li opens', () => {
    const [list] = parseHtml('<ul><li>a<li>b</ul>');

    expect(list).toMatchObject({ tag: 'ul' });
    expect((list as { children: unknown[] }).children).toHaveLength(2);
  });

  it('keeps an li inside a nested list as a child of its own list', () => {
    const [list] = parseHtml('<ul><li>a<ul><li>b</li></ul></li></ul>');

    expect((list as { children: unknown[] }).children).toHaveLength(1);
  });

  it('closes an unclosed p when the next p opens', () => {
    const nodes = parseHtml('<p>a<p>b');

    expect(nodes).toHaveLength(2);
    expect(nodes[1]).toMatchObject({ tag: 'p' });
  });
});

describe('decodeEntities', () => {
  it('decodes named and numeric entities', () => {
    expect(decodeEntities('a &amp; b &lt;c&gt; &#64; &#x41;')).toBe('a & b <c> @ A');
  });

  it('leaves unknown entities untouched', () => {
    expect(decodeEntities('&unknown;')).toBe('&unknown;');
  });

  it('decodes the accented letters used in language decks', () => {
    expect(decodeEntities('d&iacute;as, ma&ntilde;ana, Stra&szlig;e')).toBe('días, mañana, Straße');
  });
});

describe('htmlToPlainText', () => {
  it('strips tags and keeps the text', () => {
    expect(htmlToPlainText('a <b>bold <i>both</i></b> end')).toBe('a bold both end');
  });

  it('decodes entities', () => {
    expect(htmlToPlainText('Buenos d&iacute;as &amp; <b>adi&oacute;s</b>')).toBe('Buenos días & adiós');
  });

  it('puts a space at a br', () => {
    expect(htmlToPlainText('one<br>two<br />three')).toBe('one two three');
  });

  it('puts a space between blocks', () => {
    expect(htmlToPlainText('<p>one</p><p>two</p><ul><li>three</li><li>four</li></ul>')).toBe(
      'one two three four',
    );
  });

  it('collapses whitespace and trims', () => {
    expect(htmlToPlainText('  a \n\t b  <br> <br> c  ')).toBe('a b c');
  });

  it('does not use an attribute value as text', () => {
    expect(htmlToPlainText('<font color="red">x</font>')).toBe('x');
  });

  it('returns an empty string for empty or tag-only input', () => {
    expect(htmlToPlainText('')).toBe('');
    expect(htmlToPlainText('<br><b></b>')).toBe('');
  });

  it('does not throw on malformed html', () => {
    expect(() => htmlToPlainText('<b>unclosed <i>tags')).not.toThrow();
    expect(() => htmlToPlainText('text</b></p>')).not.toThrow();
    expect(() => htmlToPlainText('<b <i> & <')).not.toThrow();
    expect(htmlToPlainText('<b>unclosed <i>tags')).toBe('unclosed tags');
    expect(htmlToPlainText('text</b></p>')).toBe('text');
  });

  it('keeps a stray less-than as text', () => {
    expect(htmlToPlainText('1 < 2')).toBe('1 < 2');
  });

  it('shows an image as its alt text', () => {
    expect(htmlToPlainText("Flag of <img src='images/fr.svg' alt='France' width='90%' />")).toBe(
      'Flag of France',
    );
  });

  it('shows nothing for an image without alt text', () => {
    expect(htmlToPlainText('a <img src="x.png"> b')).toBe('a b');
    expect(htmlToPlainText('a <img src="x.png" alt="  "> b')).toBe('a b');
  });

  it('decodes entities in alt text', () => {
    expect(htmlToPlainText('<img alt="Fish &amp; chips">')).toBe('Fish & chips');
  });

  it('drops style, script and title contents', () => {
    const html =
      '<style>.a > b { color: red }</style>one<script>if (1 < 2) { x("</b>") }</script> two<title>t</title>';

    expect(htmlToPlainText(html)).toBe('one two');
  });

  it('drops a head and what is in it', () => {
    const html = '<html><head><meta charset="utf-8"><title>t</title></head><body>hi</body></html>';

    expect(htmlToPlainText(html)).toBe('hi');
  });
});

describe('parseHtml raw text elements', () => {
  it('produces no node for style, script or title', () => {
    expect(parseHtml('<style>b { color: red }</style>')).toEqual([]);
    expect(parseHtml('<script>var a = "<b>";</script>')).toEqual([]);
    expect(parseHtml('<title>Card</title>')).toEqual([]);
  });

  it('keeps the text around a dropped element', () => {
    expect(parseHtml('a<style>x</style>b')).toEqual([
      { type: 'text', text: 'a' },
      { type: 'text', text: 'b' },
    ]);
  });

  it('matches end tags without regard to case', () => {
    expect(htmlToPlainText('a<STYLE>x</Style >b')).toBe('ab');
  });

  it('does not read tags inside raw text', () => {
    expect(parseHtml('<script>document.write("<b>x</b>")</script><i>y</i>')).toEqual([
      { type: 'element', tag: 'i', attrs: {}, children: [{ type: 'text', text: 'y' }] },
    ]);
  });

  it('drops everything after an unclosed style, as a browser does', () => {
    expect(htmlToPlainText('before<style>p { color: red }<b>after</b>')).toBe('before');
  });

  it('drops only the tag of a self-closed one', () => {
    expect(htmlToPlainText('a<style/>b')).toBe('ab');
  });

  it('ignores a stray closing tag', () => {
    expect(htmlToPlainText('a</style>b</script>')).toBe('ab');
  });

  it('drops a head up to where the body starts when it is never closed', () => {
    expect(htmlToPlainText('<head><title>t</title><body>text')).toBe('text');
  });

  it('drops only the tag of a head that never ends', () => {
    expect(htmlToPlainText('<head>text <b>kept</b>')).toBe('text kept');
  });

  it('keeps an image as an element with its attributes', () => {
    expect(parseHtml("<img src='images/fr.svg' alt='France'>")).toEqual([
      { type: 'element', tag: 'img', attrs: { src: 'images/fr.svg', alt: 'France' }, children: [] },
    ]);
  });
});

describe('imageAltText', () => {
  it('returns the trimmed alt text', () => {
    expect(imageAltText({ alt: ' France ' })).toBe('France');
  });

  it('returns an empty string without alt text', () => {
    expect(imageAltText({ src: 'x.png' })).toBe('');
  });
});
