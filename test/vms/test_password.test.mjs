// 파일 용도: 제품과 브라우저 없이 시험 비밀번호 생성 및 정책 적용을 확인한다.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {syncBuiltinESMExports} from 'node:module';
import test from 'node:test';
import {createPasswords} from '../../scripts/internal/recording_auth_preparation.mjs';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';

function checkPolicy(password, username = '') {
  assert(Buffer.byteLength(password) >= 32, 'temporary password length');
  assert([/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9\s]/].every(pattern => pattern.test(password)),
    'temporary password character classes');
  assert(!/(.)\1{2}/.test(password), 'temporary password repeated characters');
  const lower = password.toLowerCase();
  for (let index = 0; index + 3 < password.length; index += 1) {
    const slice = lower.slice(index, index + 4);
    if (/^\d{4}$/.test(slice)) {
      const steps = [...slice.slice(1)].map((digit, offset) => Number(digit) - Number(slice[offset]));
      assert(!steps.every(step => step === 1) && !steps.every(step => step === -1),
        'temporary password sequential digits');
    }
    assert(!['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].some(row =>
      row.includes(slice) || row.includes([...slice].reverse().join(''))),
    'temporary password keyboard pattern');
  }
  assert(!username || !lower.includes(username.toLowerCase()), 'temporary password contains account name');
}

test('recording auth preparation creates five accepted passwords even with repeating raw entropy', context => {
  let count = 0;
  const mocked = context.mock.method(crypto, 'randomBytes', size => {
    const fixture = Buffer.alloc(size);
    fixture[size - 1] = ++count;
    return fixture;
  });
  syncBuiltinESMExports();
  try {
    const passwords = createPasswords();
    assert.equal(new Set(passwords).size, 5);
    passwords.forEach(password => checkPolicy(password));
  } finally {
    mocked.mock.restore();
    syncBuiltinESMExports();
  }
});

test('fixed character indices retain four classes without the account name', context => {
  const index=context.mock.method(crypto,'randomInt',()=>0);
  syncBuiltinESMExports();
  try {
    checkPolicy(generateTestPassword('A'),'A');
    assert.equal(index.mock.callCount(),48);
  } finally {
    index.mock.restore();
    syncBuiltinESMExports();
  }
});

test('generated passwords satisfy the account policy for short and mixed-case names', () => {
  const passwords = new Set();
  for (const username of ['', 'a', 'Z', '7', '!', 'Dashboard-Peer']) {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const password = generateTestPassword(username);
      checkPolicy(password, username);
      assert(!passwords.has(password), 'temporary password reused');
      passwords.add(password);
    }
  }
  assert.throws(() => generateTestPassword({}), {message: 'invalid temporary password account name'});
});

test('the independent policy check rejects repetition, ascending or descending digits and keyboard runs', () => {
  const valid = 'Bd7!'.repeat(8);
  checkPolicy(valid);
  for (const [start, expected] of [['bbb', /repeated/], ['0123', /sequential/], ['9876', /sequential/],
    ['qWeR', /keyboard/], ['lKjH', /keyboard/]]) {
    assert.throws(() => checkPolicy(start + valid), expected);
  }
  assert.throws(() => checkPolicy(valid, 'bD7'), /contains account name/);
});
