// On Read the Docs, the search box in the sidebar opens the search of Read the Docs, which also covers the documentation
// of the Python package. Elsewhere it stays the search of Sphinx, which covers only these pages.
document.addEventListener('readthedocs-addons-data-ready', () => {
  document.querySelector('.sphinxsidebar input[name=q]')?.addEventListener('focus', (event) => {
    event.target.blur();
    document.dispatchEvent(new CustomEvent('readthedocs-search-show'));
  });
});
