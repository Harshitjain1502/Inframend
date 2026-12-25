import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]))
from app.main import priority, priority_plan, knapsack

def test_example_priority():
    r=priority(5,4,5,15,1.72)
    assert r['score']==89.0
    assert r['level']=='High'

def test_priority_boundaries():
    assert priority(1,1,0,0)['level']=='Low'
    assert priority(3,3,3,15,1.16)['score']==59.0
    assert priority(5,5,5,30,2)['score']==100

def test_invalid_priority():
    import pytest
    with pytest.raises(ValueError): priority(6,1,0,0)

def test_priority_first_skips_unaffordable():
    records=[{'id':'a','cost':800,'score':90},{'id':'b','cost':500,'score':80},{'id':'c','cost':300,'score':70}]
    selected,deferred,remaining,total=priority_plan(records,1000)
    assert remaining==200 and total==800
    assert selected[0]['id']=='a' and deferred

def test_knapsack_never_exceeds_budget():
    records=[{'id':'a','cost':600,'score':60},{'id':'b','cost':500,'score':55},{'id':'c','cost':400,'score':50}]
    r=knapsack(records,1000)
    assert r['remaining']>=0 and r['total_cost']<=1000

def test_knapsack_does_not_round_cost_below_budget():
    records=[{'id':'a','cost':10049,'score':100}]
    result=knapsack(records,10000)
    assert result['selected']==[]
    assert result['total_cost']==0
    assert result['remaining']==10000
