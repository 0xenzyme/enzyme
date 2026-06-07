import { describe, expect, it } from "vitest";
import { collectTextBlocks } from "./textBlocks";

describe("collectTextBlocks", () => {
  it("collects readable paragraph text", () => {
    document.body.innerHTML = `<article><p>This is a long readable paragraph with enough words to translate.</p></article>`;

    const blocks = collectTextBlocks(document.body);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.id).toMatch(/^block-/);
    expect(blocks[0]?.text).toContain("long readable paragraph");
  });

  it("skips form fields and code blocks", () => {
    document.body.innerHTML = `
      <p>This is a long readable paragraph with enough words to translate.</p>
      <textarea>This private draft should not be translated.</textarea>
      <pre>const secret = "code";</pre>
      <code>inlineCode()</code>
    `;

    const blocks = collectTextBlocks(document.body);

    expect(blocks).toHaveLength(1);
  });

  it("skips invisible, short, numeric, editable, and already translated blocks", () => {
    document.body.innerHTML = `
      <article>
        <p>This visible paragraph has enough meaningful English words to translate safely.</p>
        <p style="display: none">This hidden paragraph has enough words but should be skipped.</p>
        <p style="visibility: hidden">This invisible paragraph has enough words but should be skipped.</p>
        <p>Too short.</p>
        <p>12345 67890 11:22 !!! ---</p>
        <p contenteditable="true">This editable paragraph has enough words but should not be translated.</p>
        <p contenteditable="plaintext-only">This plaintext editable paragraph should not be translated either.</p>
        <p data-enzyme-translated="true">This paragraph has already been translated and should not repeat.</p>
        <div data-enzyme-translation="true">
          <p>This injected translation layer should not be scanned as source text.</p>
        </div>
      </article>
    `;

    const blocks = collectTextBlocks(document.body);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.text).toContain("visible paragraph");
  });

  it("keeps ids stable for the same element across scans", () => {
    document.body.innerHTML = `<article><p>This is another long readable paragraph with enough words to translate.</p></article>`;

    const first = collectTextBlocks(document.body);
    const second = collectTextBlocks(document.body);

    expect(first[0]?.id).toBe(second[0]?.id);
  });
});
