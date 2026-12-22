import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension' / 'desk-pet@clowdy'))
import desk_pet_audio as D  # noqa: E402


def node(i, cls, name, title, **kw):
    return {'id': i, 'type': 'PipeWire:Interface:Node', 'info': {'props': {'media.class': cls, 'node.name': name, 'node.description': title, **kw}}}


def world(profile='a2dp-sink'):
    return [
        node(40, 'Audio/Source', 'alsa_input.pci.Mic1', 'Digital Microphone'),
        node(41, 'Audio/Source', 'bluez_input.AA', 'XY-TWS4'),
        node(42, 'Audio/Source', 'alsa_output.pci.monitor', 'Monitor of speakers'),
        node(50, 'Audio/Sink', 'alsa_output.pci.Speaker', 'Laptop Speaker'),
        node(51, 'Audio/Sink', 'alsa_output.pci.HDMI1', 'HDMI / DisplayPort 1'),
        node(52, 'Audio/Sink', 'bluez_output.AA', 'XY-TWS4', **{'device.id': 60}),
        {'id': 60, 'type': 'PipeWire:Interface:Device', 'info': {'props': {}, 'params': {
            'Profile': [{'name': profile}],
            'EnumProfile': [{'index': 0, 'name': 'off', 'priority': 0}, {'index': 2, 'name': 'a2dp-sink-sbc', 'priority': 18},
                            {'index': 3, 'name': 'a2dp-sink', 'priority': 20}, {'index': 4, 'name': 'headset-head-unit-cvsd', 'priority': 1},
                            {'index': 5, 'name': 'headset-head-unit', 'priority': 2}]}}},
        {'id': 30, 'type': 'PipeWire:Interface:Metadata', 'metadata': [
            {'key': 'default.audio.sink', 'value': {'name': 'alsa_output.pci.Speaker'}},
            {'key': 'default.audio.source', 'value': '{"name": "bluez_input.AA"}'}]},
        {'id': 70, 'type': 'PipeWire:Interface:Client', 'info': {'props': {'application.process.id': 1234}}},
        node(71, 'Stream/Input/Audio', 'desk-pet-mic', 'x', **{'client.id': 70}),
        {'id': 80, 'type': 'PipeWire:Interface:Link', 'info': {'output-node-id': 52, 'input-node-id': 71}},
    ]


class AudioTest(unittest.TestCase):
    def setUp(self):
        self.ran = []

    def out(self, args, objs=None):
        return D.audio_output(args, lambda ru, en, uz=None: en, objs or world(), lambda *a: self.ran.append(a) or True)

    def test_headset_and_monitor_are_never_microphones(self):
        self.assertEqual(D.microphones(world()), [('alsa_input.pci.Mic1', 'Digital Microphone')])

    def test_defaults(self):
        self.assertEqual(D.default_name(world(), 'default.audio.sink'), 'alsa_output.pci.Speaker')
        self.assertEqual(D.default_name(world(), 'default.audio.source'), 'bluez_input.AA')

    def test_recorder_moved_to_the_headphones_is_noticed(self):
        self.assertEqual(D.recorder_source(world(), 1234), {'bluez_output.AA'})
        self.assertEqual(D.recorder_source(world(), 99), set())

    def test_find_output_by_rough_name(self):
        outs = D.outputs(world())
        for said, want in [('xy tws34', 52), ('наушники', 52), ('headphones', 52), ('колонки', 50), ('монитор', 51), ('hdmi', 51)]:
            self.assertEqual((D.find_output(said, outs) or {}).get('id'), want, said)
        self.assertIsNone(D.find_output('холодильник', outs))

    def test_list_tells_the_muffled_mode(self):
        self.assertIn('handsfree', self.out({'action': 'list'}, world('headset-head-unit')))
        self.assertIn('music mode', self.out({'action': 'list'}))

    def test_switch_and_fix_quality(self):
        self.out({'action': 'set', 'device': 'наушники', 'quality': 'music'})
        self.assertEqual(self.ran, [('wpctl', 'set-profile', '60', '3'), ('wpctl', 'set-default', '52')])

    def test_unknown_device_changes_nothing(self):
        self.assertIn('No device', self.out({'action': 'set', 'device': 'холодильник'}))
        self.assertEqual(self.ran, [])


if __name__ == '__main__':
    unittest.main()
