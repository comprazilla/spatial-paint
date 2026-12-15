"""Regressão do gerador em catálogo temporário, sem tocar nos perfis do Studio."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

import generate as g
from capture import measure


class GeneratorTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        paths = patch.multiple(g, HERE=root, LIB=root/'personagens')
        paths.start()
        self.addCleanup(paths.stop)

    def test_reference(self):
        p = g.generate('sora', 'Sora', sheet=g.GUIDE)
        self.assertTrue(all(v==1 for axis in p['scales'].values() for v in axis.values()))
        for name in ['pigment.bin','groups.json','iris.bin']:
            self.assertTrue((g.LIB/'sora'/name).read_bytes()==(g.SOURCE/name).read_bytes())
        self.assertIsNone(p['measurements']['depth']['arm'])
        with self.assertRaises(ValueError):
            g.generate('sora','Duplicata')

    def test_inherit(self):
        changes = {'width':{'waist':1.12,'arm':1.1}}
        g.generate('base','Base',overrides=changes)
        p = g.generate('filha','Filha','base',overrides={'depth':{'chest':.91}})
        self.assertEqual(p['scales']['width']['waist'],1.12)
        g.generate('clone','Clone',overrides=g.read(g.LIB/'filha'/'recipe.json'))
        def load(key):
            return np.fromfile(g.LIB/key/'pigment.bin',dtype=g.RECORD)['xyz']
        a,b = load('base'),load('filha')
        self.assertTrue(np.array_equal(b,load('clone')))
        self.assertTrue(np.array_equal(a[:,:2],b[:,:2]))
        self.assertGreater(np.count_nonzero(a[:,2]!=b[:,2]),10000)
        self.assertEqual(len(g.read(g.HERE/'catalog.json')),3)

    def test_profile_independent_of_front(self):
        data = measure(g.GUIDE)
        data['depth']['waist'] *= 1.1
        with patch('capture.measure',side_effect=[measure(g.GUIDE),data]):
            p = g.generate('perfil','Perfil',sheet=g.SOURCE/'iris.bin')
        self.assertEqual(p['scales']['depth']['waist'],1.1)
        self.assertEqual(p['scales']['width']['waist'],1.)

    def test_invalid(self):
        with self.assertRaises(ValueError):
            measure(g.SOURCE/'iris.bin')
        for args in ({'key':'../fora'}, {'key':'teste','overrides':{'width':{'braco':1}}}):
            with self.assertRaises(ValueError):
                g.generate(name='Teste',**args)
        self.assertFalse(g.LIB.exists())


if __name__ == '__main__':
    unittest.main()
