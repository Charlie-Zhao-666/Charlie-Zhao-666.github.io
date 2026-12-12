"""Community sigma distribution and immutable launch records."""
from dataclasses import dataclass,asdict
import math
import heapq
from .geometry import capsule_hit

def radial_cdf(q,sigma):
    if sigma<=0:raise ValueError('sigma must be positive')
    q=max(0,min(1,q))
    return math.erf(q*sigma/math.sqrt(2))+(1-math.erf(sigma/math.sqrt(2)))*q

def sample_dispersion(rng,sigma,a,b):
    if sigma<=0 or a<0 or b<0:raise ValueError('invalid dispersion parameters')
    phi=rng.uniform(0,2*math.pi);r=rng.gauss(0,1/sigma)
    if abs(r)>1:r=rng.uniform(-1,1)
    return a*r*math.cos(phi),b*r*math.sin(phi)

def dispersion_axes(distance,impact_angle):
    """15km snapshot scaling is an explicit Demo approximation, not GameParams.

    H=192,V=120.1 are treated as native semiaxes; no silent /2 conversion.
    The reference snapshot is not a claim of a verified in-game sea ellipse.
    """
    if abs(impact_angle)<math.radians(3):raise ValueError('shallow_projection')
    a=192*distance/15000
    normal_b=120.1*distance/15000
    return a,normal_b/math.sin(abs(impact_angle))

@dataclass(frozen=True)
class Shot:
    shot_id:int
    salvo_id:int
    launch:float
    arrival:float
    x:float
    y:float
    nominal_x:float
    nominal_y:float
    elevation:float
    bearing:float
    offset_cross:float=0
    offset_along:float=0
    expected_tof:float=0
    config_id:str='community_yamato_AP'
    stationary_probability:float|None=None

def _probability(value):
    if value is not None and (isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not 0<=value<=1):
        raise ValueError('stationary probability must be None or finite in [0,1]')
    return value

def _rates(hits,total,probabilities):
    known=[p for p in probabilities if p is not None]
    missing=max(0,total-len(known));expected=math.fsum(known) if not missing else None
    reason=('no_shots' if not total else 'missing_stationary_baseline' if missing else
            'zero_stationary_expectation' if not expected else None)
    return {'absolute_hit_rate':hits/total if total else None,
            'relative_hit_rate':hits/expected if expected and not reason else None,
            'expected_hits_stationary':expected,'baseline_missing':missing,
            'relative_unavailable_reason':reason}

class ShotBook:
    def __init__(self):
        self.shots=[];self.results={};self.invalid=0;self.invalid_reasons=[]
        self._pending=[]
    def add(self,*args,**kwargs):
        s=Shot(*args,**kwargs);_probability(s.stationary_probability)
        self.shots.append(s);heapq.heappush(self._pending,(s.arrival,s.shot_id,s));return s
    def record_invalid(self,shot_id,salvo_id,reason,stationary_probability=None):
        _probability(stationary_probability)
        self.invalid+=1
        self.invalid_reasons.append({'shot_id':shot_id,'salvo_id':salvo_id,'reason':reason,
                                     'stationary_probability':stationary_probability})
    def settle(self,now,target_at,length,width):
        added=[]
        while self._pending and self._pending[0][0]<=now+1e-9:
            _,_,s=heapq.heappop(self._pending)
            target=target_at(s.arrival)
            hit=capsule_hit(s.x,s.y,target.x,target.y,target.yaw,length,width)
            result=dict(asdict(s),hit=hit,target_x=target.x,target_y=target.y,target_yaw=target.yaw,
                        actual_tof=s.arrival-s.launch,status='hit' if hit else 'miss')
            self.results[s.shot_id]=result;added.append(result)
        return added
    def summary(self):
        hits=sum(r['hit'] for r in self.results.values())
        n=len(self.results);total=len(self.shots)+self.invalid
        ps=[s.stationary_probability for s in self.shots]+[r.get('stationary_probability') for r in self.invalid_reasons]
        rates=_rates(hits,total,ps)
        salvos=self.salvos()
        included=[r['relative_hit_rate'] for r in salvos.values() if r['relative_included']]
        pending=sum(not r['complete'] for r in salvos.values())
        excluded=sum(r['complete'] and not r['relative_included'] for r in salvos.values())
        reason=None
        if not included:
            if not total:reason='no_shots'
            elif any(r['complete'] and r['baseline_missing'] for r in salvos.values()):reason='missing_stationary_baseline'
            elif any(r['complete'] and r['expected_hits_stationary']==0 for r in salvos.values()):reason='zero_stationary_expectation'
            else:reason='awaiting_completed_salvo'
        return {'fired_valid':len(self.shots),'settled':n,'inflight':len(self.shots)-n,'total_fired':total,
                'hits':hits,'invalid':self.invalid,'hit_rate':hits/n if n else None,
                'denominator':'settled valid projectiles (legacy)',
                'absolute_denominator':'all fired rounds including inflight and invalid model samples',
                'relative_denominator':'each complete salvo uses its own sum(p_i); then equal arithmetic mean of H_k/E_k',
                **rates,
                'pooled_relative_hit_rate':rates['relative_hit_rate'],
                'pooled_relative_unavailable_reason':rates['relative_unavailable_reason'],
                'relative_hit_rate':math.fsum(v/len(included) for v in included) if included else None,
                'relative_unavailable_reason':reason,
                'relative_aggregation':'equal_weight_mean_of_completed_salvos',
                'relative_salvos_included':len(included),'relative_salvos_pending':pending,
                'relative_salvos_excluded':excluded,
                'relative_excluded_missing_baseline':sum(r['complete'] and r['baseline_missing']>0 for r in salvos.values()),
                'relative_excluded_zero_expectation':sum(r['complete'] and r['expected_hits_stationary']==0 for r in salvos.values())}
    def salvos(self):
        out={};probabilities={}
        for s in self.shots:
            r=out.setdefault(s.salvo_id,{'valid':0,'settled':0,'hits':0,'invalid':0,'fired':0})
            r['valid']+=1;r['fired']+=1;probabilities.setdefault(s.salvo_id,[]).append(s.stationary_probability)
            if s.shot_id in self.results:r['settled']+=1;r['hits']+=self.results[s.shot_id]['hit']
        for row in self.invalid_reasons:
            salvo=row['salvo_id'];r=out.setdefault(salvo,{'valid':0,'settled':0,'hits':0,'invalid':0,'fired':0})
            r['invalid']+=1;r['fired']+=1;probabilities.setdefault(salvo,[]).append(row.get('stationary_probability'))
        for salvo,r in out.items():
            r.update(_rates(r['hits'],r['fired'],probabilities[salvo]))
            r['complete']=r['settled']==r['valid']
            r['relative_hit_rate_provisional']=r['relative_hit_rate']
            if not r['complete']:
                r['relative_hit_rate']=None;r['relative_unavailable_reason']='awaiting_completed_salvo'
            r['relative_included']=r['complete'] and r['relative_hit_rate'] is not None
        return out
