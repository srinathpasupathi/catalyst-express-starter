'use strict';

const $ = (id) => document.getElementById(id);
let nextPage = 1;

async function call(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error('No answer from the server. Try again.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || `The server answered ${response.status}.`);
  return body;
}

// textContent, never innerHTML: titles come from other people.
function row(link) {
  const item = document.createElement('li');
  const anchor = document.createElement('a');
  anchor.href = link.url;
  anchor.rel = 'noopener noreferrer';
  anchor.textContent = link.title;
  const host = document.createElement('span');
  host.textContent = new URL(link.url).host;
  item.append(anchor, host);
  return item;
}

async function loadMore() {
  $('list-error').textContent = '';
  $('more').disabled = true;
  try {
    const { links, nextPage: next } = await call(`/api/links?page=${nextPage}`);
    if (nextPage === 1) $('links').replaceChildren();
    $('links').append(...links.map(row));
    $('empty').hidden = $('links').children.length > 0;
    $('more').hidden = !next;
    if (next) nextPage = next;
  } catch (err) {
    $('list-error').textContent = err.message;
  }
  $('more').disabled = false;
}

$('more').addEventListener('click', loadMore);

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.target.querySelector('button');
  const { url, title, token } = Object.fromEntries(new FormData(event.target));
  $('add-error').textContent = '';
  $('add-done').textContent = '';
  button.disabled = true;
  try {
    await call('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token.trim()}` },
      body: JSON.stringify({ url, title }),
    });
    $('url').value = '';
    $('link-title').value = '';
    $('add-done').textContent = 'Link added.';
    nextPage = 1;
    await loadMore();
  } catch (err) {
    $('add-error').textContent = err.message;
  }
  button.disabled = false;
});

call('/api/site').then(({ title }) => { document.title = title; $('title').textContent = title; }, () => {});
loadMore();
