import io, json, unittest
from unittest.mock import patch
import analyze as a

def r(seed, strategy='esperta', outcome='win', phase='confirm', fuel=10):
    return dict(id=f'{phase}-{seed}-{strategy}-{fuel}',phase=phase,seed=seed,crew=4,
                strategy=strategy,outcome=outcome,resources=dict(fuel=fuel,materials=10,medical=10))

class Analysis(unittest.TestCase):
    def test_bounds_and_thresholds(self):
        rr=[r(i) for i in range(90)] + [r(i,outcome='incomplete') for i in range(90,100)]
        c=a.cell_rows(rr)[0]
        self.assertAlmostEqual(c['unresolved_min'],.9)
        self.assertAlmostEqual(c['unresolved_max'],1.)
        self.assertEqual(c['resolved_win'],1.)
        t=a.thresholds([c])
        self.assertEqual(t[-2]['status'],'supported_among_tested')
        self.assertEqual(t[-1]['status'],'not_demonstrated')

    def test_pairing_excludes_unresolved(self):
        rows=[r(1),r(2,outcome='incomplete'),r(3),r(1,'adaptive','loss'),r(2,'adaptive','win')]
        c=a.pair_rows(rows)[0]
        self.assertEqual((c['paired'],c['both_terminal'],c['only_b']),(2,1,1))

    def test_phase_leakage_and_duplicate(self):
        for attempts in ([r(1),r(1)], [r(1),r(1,phase='explore')]):
            with patch('builtins.open',return_value=io.StringIO('\n'.join(map(json.dumps,attempts)))):
                with self.assertRaises(ValueError):
                    list(a.records(['fixture']))

    def test_proposal_and_pareto(self):
        explore = [r(1,phase='explore',fuel=20), r(2,phase='explore',fuel=10)]
        self.assertIn(dict(fuel=100,materials=100,medical=100),[x['resources'] for x in a.proposals(a.cell_rows(explore))])
        confirmed = [r(i,fuel=fuel) for i in range(200) for fuel in (10,20)]
        t = a.thresholds(a.cell_rows(confirmed))
        self.assertEqual(len(t),5)
        self.assertTrue(all(x['fuel']==10 for x in t))

if __name__ == '__main__': unittest.main()
