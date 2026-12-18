import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'extension' / 'desk-pet@clowdy'))
import desk_pet_wake as W  # noqa: E402

w = lambda text, conf=1.0: [(x, conf) for x in text.split()]


class WakeTest(unittest.TestCase):
    def test_wake_alone_and_with_request(self):
        self.assertEqual(W.find_wake(w('эй бу'), 'Бу'), 2)
        self.assertEqual(W.find_wake(w('эй бу включи музыку'), 'Бу'), 2)
        self.assertEqual(W.find_wake(w('ну привет бу'), 'Бу'), 3)

    def test_whole_words_only(self):
        for text in ['эй будь добр', 'будильник поставь', 'привет боря', 'слушай бухгалтер звонил']:
            self.assertIsNone(W.find_wake(w(text), 'Бу'), text)

    def test_unsure_name_does_not_wake(self):
        self.assertIsNone(W.find_wake([('эй', 1.0), ('бу', 0.4)], 'Бу'))

    def test_other_name(self):
        self.assertEqual(W.find_wake(w('эй каспер'), 'Каспер'), 2)
        self.assertIsNone(W.find_wake(w('эй бу'), 'Каспер'))

    def test_name_vosk_does_not_know(self):
        self.assertEqual(W.find_wake(w('привет а сми какая погода'), 'Асми'), 3)
        self.assertEqual(W.find_wake(w('слушай а сми открой терминал'), 'Асми)'), 3)
        self.assertEqual(W.find_wake(w('эй осми'), 'Асми'), 2)
        self.assertIsNone(W.find_wake(w('эй а самый главный'), 'Асми'))
        self.assertIsNone(W.find_wake(w('привет асмик'), 'Бу'))

    def test_name_alone_or_first(self):
        self.assertEqual(W.find_wake(w('асми'), 'Асми'), 1)
        self.assertEqual(W.find_wake(w('а сми открой ютуб'), 'Асми'), 2)
        self.assertEqual(W.find_wake(w('бу'), 'Бу'), 1)
        self.assertIsNone(W.find_wake(w('открой ютуб асми'), 'Асми'))
        self.assertIsNone(W.find_wake(w('а самое главное'), 'Асми'))


if __name__ == '__main__':
    unittest.main()
