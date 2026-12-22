"""Every link between the documents leads to a file that exists, and to a heading that exists."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = [ROOT / 'README.md', ROOT / 'README.ru.md', ROOT / 'README.uz.md', *sorted((ROOT / 'docs').glob('*.md'))]


def anchor(heading):
    """GitHub's: lower case, punctuation away (letters of any alphabet stay), spaces -> '-'"""
    return re.sub(r'[^\w\- ]', '', heading.strip().lower()).replace(' ', '-')


def anchors(path):
    text = path.read_text()
    return {anchor(m) for m in re.findall(r'^#+ (.+)$', text, re.M)} | set(re.findall(r'<a (?:name|id)="([^"]+)"', text))


def links(path):
    text = re.sub(r'```.*?```', '', path.read_text(), flags=re.S)
    return re.findall(r'\]\(([^)\s]+)\)', text) + re.findall(r'href="([^"]+)"', text) + re.findall(r'src="([^"]+)"', text)


class Links(unittest.TestCase):
    def test_every_link_leads_somewhere(self):
        bad = []
        for doc in DOCS:
            if not doc.exists():
                continue
            for link in links(doc):
                if re.match(r'[a-z]+:', link):
                    continue  # the internet
                target, _, part = link.partition('#')
                file = (doc.parent / target).resolve() if target else doc
                if not file.exists():
                    bad.append(f'{doc.name}: {link} (no such file)')
                elif part and file.suffix == '.md' and part not in anchors(file):
                    bad.append(f'{doc.name}: {link} (no such heading)')
        self.assertEqual(bad, [])

    def test_the_three_readmes_point_to_each_other(self):
        for doc, others in (('README.md', ('README.ru.md', 'README.uz.md')), ('README.ru.md', ('README.md', 'README.uz.md')),
                            ('README.uz.md', ('README.md', 'README.ru.md'))):
            head = (ROOT / doc).read_text()[:1500]
            for o in others:
                self.assertIn(f'href="{o}"', head, doc)


if __name__ == '__main__':
    unittest.main()
