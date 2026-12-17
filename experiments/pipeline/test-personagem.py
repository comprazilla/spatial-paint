"""Exercita o registro de trabalho sem escrever nos estudos publicados."""
from pathlib import Path
import contextlib
import io
import os
import sys
import tempfile
import unittest
from unittest.mock import patch
import personagem as pipeline


class Registro(unittest.TestCase):
    def test_fluxo(self):
        self.addCleanup(os.chdir, Path.cwd())
        with tempfile.TemporaryDirectory() as d, patch.object(pipeline, 'ROOT', Path(d)):
            root = Path(d)
            (root / 'experiments').mkdir()
            image = pipeline.MANUAL.parents[1] / 'experiments/assets/masculino.webp'
            ref = root / 'folha'
            ref.write_bytes(image.read_bytes())

            def run(*args):
                out = io.StringIO()
                with patch.object(sys, 'argv', ['personagem', args[0], 'teste', *args[1:]]), contextlib.redirect_stdout(out):
                    pipeline.main()
                return out.getvalue()

            self.assertIn('Etapa referencias', run('iniciar','masculino','folha'))
            with self.assertRaises(FileExistsError):
                run('iniciar','masculino','folha')
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                run('concluir','volume','fora de ordem','folha')
            with self.assertRaises(ValueError):
                run('concluir','referencias','prova ausente','ausente')
            with patch.object(pipeline.subprocess,'run') as audit:
                for step in pipeline.STEPS:
                    self.assertIn('Etapa '+step,run('status'))
                    Path(step).write_text('teste '+step)
                    run('concluir',step,'resultado '+step,step)
                self.assertEqual(audit.call_count, 2)
            self.assertIn('9 / 9',run('status'))
            Path('volume').write_text('alterado')
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                run('status')
            self.assertIn('Etapa volume',run('voltar','volume'))
            ref.write_bytes(b'alterado')
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                run('status')
            os.chdir(pipeline.MANUAL.parents[1])


if __name__ == '__main__':
    unittest.main()
