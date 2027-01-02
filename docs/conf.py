# Sphinx settings of the documentation of the web interface. The theme and its options are those of the documentation of
# the Python package (doc/conf.py there), so that the two look like one site.
project = 'scadnano'
author = 'David Doty'
copyright = '2019, David Doty'

extensions = ['myst_parser', 'sphinx.ext.intersphinx']
myst_heading_anchors = 4
intersphinx_mapping = {'python-package': ('https://scadnano.readthedocs.io/projects/python/en/latest/', None)}
intersphinx_disabled_reftypes = ['*']  # only links that name the Python package go there
exclude_patterns = ['_build']

html_theme = 'alabaster'
html_theme_options = {'page_width': '100%', 'body_max_width': '900px', 'sidebar_width': '300px', 'fixed_sidebar': True,
                      'globaltoc_maxdepth': 4}
html_sidebars = {'**': ['globaltoc.html', 'searchbox.html']}
html_static_path = ['_static']
html_js_files = ['search.js']
