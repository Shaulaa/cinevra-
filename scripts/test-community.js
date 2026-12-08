const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('js/community-store.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/community.js', 'utf8'), ctx);
const { publication, item, create, normalizePost } = ctx.CinevraCommunity;
const { filterAndSortCommunityPosts } = ctx;
const authorUuid = '20000000-0000-4000-8000-000000000001';
const draft = { kind: 'review', sourceKey: 'movie:1', displayName: ' Viewer ', body: '<img src=x onerror=alert(1)>', title: 'A film', rating: 8, spoilers: true, items: [{ id: 1, type: 'movie', title: 'A film', note: 'PRIVATE', episodes: ['1:1'], posterPath: 'https://evil.test/image.jpg' }] };
const result = publication(draft);
assert.equal(result.p_display_name, 'Viewer');
assert.equal(result.p_body, draft.body, 'Text stays text, rendering must use DOM text APIs');
assert.equal(result.p_items[0].posterPath, null);
assert.equal('note' in result.p_items[0], false);
assert.equal('episodes' in result.p_items[0], false);
for (const patch of [{ displayName: 'email@example.test' }, { body: '' }, { body: 'a'.repeat(601) }, { rating: 11 }, { items: [] }, { kind: 'bad' }]) assert.throws(() => publication({ ...draft, ...patch }));
assert.throws(() => item({ ...draft.items[0], id: 0 }));
const normalizedWithKey = normalizePost({ id: 'p1', user_id: 'secret-uid', author_key: authorUuid, display_name: 'Viewer' });
assert.equal(normalizedWithKey.author_key, authorUuid);
assert.equal('user_id' in normalizedWithKey, false, 'Normalized public post must never expose user_id');
assert.equal(normalizePost({ id: 'p2', display_name: 'Viewer' }).author_key, null, 'Missing author_key normalizes to null');
assert.equal(normalizePost({ id: 'p3', author_key: 'not-a-uuid', display_name: 'Viewer' }).author_key, null);

// Uji helper murni filterAndSortCommunityPosts (pencarian judul, item, isi, penulis, urutan & non-mutasi).
assert.equal(typeof filterAndSortCommunityPosts, 'function');
const samplePosts = [
  {
    id: 'old-popular',
    title: 'Late Night Sci-Fi',
    body: 'Slow burn space mysteries for rainy nights.',
    display_name: 'Nadia',
    like_count: 14,
    created_at: '2026-10-01T10:00:00Z',
    items: [{ id: 10, type: 'movie', title: 'Solaris' }, { id: 11, type: 'movie', title: 'Arrival' }]
  },
  {
    id: 'newest-mid',
    title: 'Past Lives',
    body: 'Quiet, devastating, and beautifully framed.',
    display_name: 'Bima',
    like_count: 5,
    created_at: '2026-10-15T12:00:00Z',
    items: [{ id: 20, type: 'movie', title: 'Past Lives' }]
  },
  {
    id: 'mid-tied-likes',
    title: 'Weekend Comfort Picks',
    body: 'Warm studio comedies.',
    display_name: 'Raka',
    like_count: 14,
    created_at: '2026-10-10T08:00:00Z',
    items: [{ id: 30, type: 'movie', title: 'Paddington 2' }]
  }
];
const snapshotOrder = samplePosts.map(post => post.id);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { query: '  SCI-FI ' }).map(p => p.id),
  ['old-popular'],
  'Search matches post title case-insensitively'
);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { query: 'paddington' }).map(p => p.id),
  ['mid-tied-likes'],
  'Search matches nested item title'
);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { query: 'devastating' }).map(p => p.id),
  ['newest-mid'],
  'Search matches post body'
);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { query: 'bima' }).map(p => p.id),
  ['newest-mid'],
  'Search matches author display_name'
);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { query: 'no-such-film' }),
  [],
  'Search returns empty array when nothing matches'
);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { sort: 'newest' }).map(p => p.id),
  ['newest-mid', 'mid-tied-likes', 'old-popular'],
  'Newest sort orders by created_at descending'
);
assert.deepEqual(
  filterAndSortCommunityPosts(samplePosts, { sort: 'popular' }).map(p => p.id),
  ['mid-tied-likes', 'old-popular', 'newest-mid'],
  'Popular sort orders by like_count descending with created_at descending tie-breaker'
);
assert.deepEqual(
  samplePosts.map(post => post.id),
  snapshotOrder,
  'filterAndSortCommunityPosts must never mutate the input array'
);
(async () => {
  let actor = { id: 'one' }, resolve;
  const calls = [];
  const store = create({
    user: () => actor,
    client: {
      rpc: async (name, args) => {
        calls.push({ name, args });
        if (name === 'community_feed') {
          return { data: [{ id: 'post-1', user_id: 'secret-uid', author_key: authorUuid, display_name: 'Viewer' }], error: null };
        }
        if (name === 'community_author_profile') {
          return { data: { user_id: 'secret-uid', author_key: authorUuid, display_name: ' Viewer ', review_count: 3, list_count: 2, member_since: '2026-10-20T00:00:00Z' }, error: null };
        }
        if (name === 'community_author_posts') {
          return { data: [{ id: 'post-2', user_id: 'secret-uid', author_key: authorUuid, kind: 'review', display_name: 'Viewer' }], error: null };
        }
        return { data: [], error: null };
      }
    }
  });
  const feedRows = await store.feed({ cursor: { id: 'post', created_at: '2026-10-20T00:00:00Z' } });
  assert.equal(calls[0].args.p_before_id, 'post');
  assert.equal(feedRows[0].author_key, authorUuid);
  assert.equal('user_id' in feedRows[0], false);
  await store.publish(draft);
  assert.equal(calls[1].name, 'community_publish');
  actor = null;
  await assert.rejects(store.like('post', true), /Sign in/);
  await store.feed();
  // Uji authorProfile & listByAuthor untuk tamu (anon) dan validasi UUID.
  const profile = await store.authorProfile(authorUuid);
  assert.deepEqual({ ...profile }, { author_key: authorUuid, display_name: 'Viewer', review_count: 3, list_count: 2, member_since: '2026-10-20T00:00:00Z' });
  const authorPosts = await store.listByAuthor(authorUuid, { filter: 'review', cursor: { id: 'post-1', created_at: '2026-10-20T00:00:00Z' } });
  const authorCall = calls.at(-1);
  assert.equal(authorCall.name, 'community_author_posts');
  assert.equal(authorCall.args.p_author_key, authorUuid);
  assert.equal(authorCall.args.p_kind, 'review');
  assert.equal(authorCall.args.p_before_id, 'post-1');
  assert.equal(authorPosts[0].author_key, authorUuid);
  assert.equal('user_id' in authorPosts[0], false);
  const callCountBeforeInvalid = calls.length;
  assert.equal(await store.authorProfile('invalid-key'), null);
  assert.deepEqual([...(await store.listByAuthor('invalid-key'))], []);
  assert.equal(calls.length, callCountBeforeInvalid, 'Invalid authorKey must not hit Supabase RPC');
  // Fallback saat migrasi profil publik belum diterapkan di database.
  const missing = create({ user: () => null, client: { rpc: async () => ({ error: { code: 'PGRST202' } }) } });
  await assert.rejects(missing.feed(), /being prepared/);
  assert.equal(await missing.authorProfile(authorUuid), null, 'authorProfile falls back gracefully when RPC is missing');
  assert.deepEqual([...(await missing.listByAuthor(authorUuid))], [], 'listByAuthor falls back gracefully when RPC is missing');
  const unmigratedFeed = create({ user: () => null, client: { rpc: async () => ({ data: [{ id: 'legacy-1', display_name: 'Legacy' }], error: null }) } });
  assert.equal((await unmigratedFeed.feed())[0].author_key, null);
  actor = { id: 'one' };
  const racing = create({ user: () => actor, client: { rpc: () => new Promise(done => { resolve = done; }) } });
  const request = racing.like('post', true); actor = { id: 'two' }; resolve({ data: true });
  await assert.rejects(request, /account changed/);
  console.log('Community public projection, author profiles, search/sort filter, fallback, draft validation, guest access, error handling and account-race tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
