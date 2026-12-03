import test from "node:test";
import assert from "node:assert/strict";

import { mintApiToken, hashApiToken, tokenPrefix } from "../src/lib/api_token.js";

test("自动化令牌格式、前缀与哈希", async () => {
  const { token, prefix } = mintApiToken();
  assert.match(token, /^cc_[A-Za-z0-9_-]{20,}$/);
  assert.equal(prefix, `${token.slice(0, 10)}…`);
  assert.equal(tokenPrefix(token), prefix);

  const hash = await hashApiToken(token);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, await hashApiToken(token));
  assert.notEqual(hash, token);
  assert.notEqual(hash, await hashApiToken(mintApiToken().token));
});
