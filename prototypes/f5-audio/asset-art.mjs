// Illustrazioni vettoriali originali per il prototipo F5. Nessun input esterno.
const path=(d,f,s='none',w=1)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
const box=(x,y,w,h,fill,stroke='none',r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
const ell=(x,y,a,b,fill,stroke='none')=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+a+'" ry="'+b+'" fill="'+fill+'" stroke="'+stroke+'"/>';
const group=(tf,s,other='')=>'<g transform="'+tf+'" '+other+'>'+s+'</g>';
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const svg=(w,h,label,body)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img"><title>'+label.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</title>'+body+'</svg>\n';
const grads=(accent,atmo)=>'<defs><radialGradient id="sky" cx="63%" cy="37%"><stop stop-color="'+atmo+'"/><stop offset="60%" stop-color="#101824"/><stop offset="100%" stop-color="#05080e"/></radialGradient><radialGradient id="glow"><stop stop-color="'+accent+'" stop-opacity=".46"/><stop offset="100%" stop-color="'+accent+'" stop-opacity="0"/></radialGradient><linearGradient id="metal" x1="0" x2="1" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#a8bcc1"/><stop offset=".31" stop-color="#51636c"/><stop offset=".55" stop-color="#273942"/><stop offset=".60" stop-color="#4b5357"/><stop offset="1" stop-color="#101622"/></linearGradient><linearGradient id="dark" x2="0" y2="1"><stop stop-color="#405661"/><stop offset="1" stop-color="#121923"/></linearGradient><linearGradient id="warm" x2="0" y2="1"><stop stop-color="'+accent+'"/><stop offset="1" stop-color="#774236"/></linearGradient><linearGradient id="rim"><stop stop-color="#98b9c9"/><stop offset=".55" stop-color="#586c77"/><stop offset="1" stop-color="#222b33"/></linearGradient></defs>';
const steel='url(#metal)', dark='url(#dark)', rim='url(#rim)', warm='url(#warm)', glow='url(#glow)';
const ship=(x,y,s=1,angle=0)=>group('translate('+x+' '+y+') rotate('+angle+') scale('+s+')',
  path('M-257 41-154 8-86-44-78-84 88-72 137-43 169-33 230 9 166 32 127 61-30 70-110 43-258 55Z','#101822','#566771',2)+
  path('M-250 43-156 10-74-43 104-45 153-10 229 9 157 27 99 40-67 41-110 35Z',steel,'#9dacb4',2)+
  path('M-86-45-72-87 60-80 112-65 144-42 85-38Z',dark,'#778694',2)+
  path('M-23-76 62-69 99-60 75-54-21-60Z','#131e29','#819fab',1)+
  repeat(11,i=>box(-14+i*7,-66+i*.47,4,3,i%4===0?'#f0b37a':'#abecf7'))+
  path('M-205 41-159 21-74-35 22-36 35-18-65-5-111 24Z','#253643','#728690')+
  path('M-101 31-52 2 82-2 111 12 67 22Z','#161e29','#77858a')+
  path('M-107 43-28 68 123 61 158 34Z',dark,'#465663')+
  repeat(9,i=>path('M'+(-70+i*21)+' 46l12 9 13-1', 'none','#70848b',1.2))+
  path('M-174 24-230 10-242 31-205 43Z',steel,'#8ba1a7')+
  path('M-239 20-280 28-301 43-258 46-225 30Z','#405965','#8ad3e6',2)+
  path('M-259 37-325 55-265 48Z','#86cfe3')+
  repeat(28,i=>path('M'+(-157+i*12)+' '+(32-i%5*11)+'l'+(3+i%9)+' -1','none',i%4?'#93abb2':'#bd8e6e',.7))+
  repeat(6,i=>box(104+i*9,8-i*.3,3,4,i%2?'#e7b578':'#bde8e9'))+
  path('M169-4l22 10-23 5M34-74l16-39 6 36M-21-81l-24-20-10 5','none','#9bafba',2)
);
const crate=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',
  path('M-76-39-29-64 75-41 91 5 54 46-58 35-84 9Z',dark,'#748e9c',2)+
  path('M-76-39 29-20 54 46-58 35-84 9Z',steel,'#8ea5a8',3)+
  path('M29-20 75-41 91 5 54 46Z','#26363f','#819097',2)+
  repeat(6,i=>path('M'+(-65+i*15)+' '+(-30+i*2.7)+'l11 57','none','#4c626b',2))+
  path('M-64-31 21-18 25-7-61-21Z',warm)+box(-50,-6,32,14,'#17252c','#9baab0')+
  box(-20,20,20,6,'#edac68')+path('M64-19l7 16-8 9','none','#82b2be',2));
const portal=(x,y,s=1,angle=0)=>group('translate('+x+' '+y+') rotate('+angle+') scale('+s+')',
  ell(0,0,180,118,glow)+ell(0,0,144,82,'#112629','#8acbd1')+
  repeat(11,i=>group('rotate('+(i*4-18)+')',ell(i*.9,i*.7,39+i*9,23+i*4,'none',['#f0c37f','#9ee1df','#3c697a','#536785'][i%4])))+
  ell(4,4,32,22,'#06151b','#94d1da')+
  repeat(10,i=>group('rotate('+i*36+')',path('M-174-12l21 6 11 11-27 4Z','#a3c6c5'))));
const antenna=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',
  path('M-54 106-19 20 1-3 15 27 37 106Z',steel,'#91a5a9',2)+
  path('M-87-58Q-45 40 33 11Q81-17 72-98Q-41-91-87-58Z',dark,'#b5c8ce',2)+
  path('M-87-58Q-47-8 72-98M-43-56L-3-20 76-109','none','#abccd9',2)+
  ell(81,-113,8,7,'#efbc84')+repeat(3,i=>path('M'+(65+i*10)+' '+(-140-i*7)+'q45 13 43 48','none','#56aabe',2)));
const droplet=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',path('M0-57C-11-31-40-7-38 17c0 52 76 52 76 0 2-24-26-48-38-74Z',warm,'#efc084',3)+path('M-19 15q3 19 18 23','none','#f8e1ae',3));
const panel=(x,y,s=1,content='')=>group('translate('+x+' '+y+') scale('+s+')',box(-123,-83,246,157,'#0e161e','#697a85',13)+box(-111,-72,222,127,'#152c36','#3c646e',8)+repeat(9,i=>path('M-105 '+(-63+i*13)+'h210','none','#294550'))+box(-84,63,138,4,'#596a71')+box(79,60,22,8,'#dca366')+content);
const line=(pts,s='#8ddedf')=>path(pts,'none',s,3);
const bolt=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',path('M31-104-58 19-4 9-38 113 68-19 13-13Z',warm,'#ffe9b2',2)+line('M28-97-45 13 11 0-27 85','#faf0cb'));
const gear=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',repeat(10,i=>group('rotate('+i*36+')',box(-12,-79,24,33,steel,'#a5bac4',4)))+ell(0,0,59,59,steel,'#93a8b1')+ell(0,0,30,30,'#18212c','#9da9ad')+ell(0,0,20,20,'#253642','#63838d'));
const pod=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',
  path('M-70 9-48-65-16-93 22-95 53-61 66 8 38 61 13 84-17 83-47 60Z',steel,'#afc6cd',2)+
  path('M-37-64-12-79 19-78 41-58 51-18 28 12-29 12-52-19Z','#132b35','#92cbd5',2)+
  elPerson()+path('M-60-4-46 36-25 65 23 67 45 38 56-5','none','#c99d76',3)+
  repeat(6,i=>box(-33+i*11,47,5,4,'#f3bc75')));
const elPerson=()=>ell(0,-39,18,23,'#0a1119')+path('M-38 0q1-29 38-25Q36-24 39 0Z','#101922');
const station=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',
  repeat(6,i=>group('rotate('+i*60+')',path('M-15-57-11-158 16-160 20-58Z',steel,'#9eb6ba',2)+box(-28,-147,56,35,dark,'#9eb6ba')+repeat(6,j=>box(-21+j*8,-134,4,5,'#b7dbe0'))))+
  ell(0,0,99,70,steel,'#a1aeb5')+ell(0,0,76,52,'#102029','#a2d4d8')+ell(0,0,55,33,'#223844','#4e909c')+
  repeat(14,i=>group('rotate('+i*25.71+')',box(-3,-63,6,6,'#eca669'))));
const horizon=(c='#689a9f')=>ell(670,772,600,482,'#0c202a',c)+ell(681,777,600,470,'#142d37')+
  repeat(16,i=>path('M'+(308+i*28)+' '+(524-i%4*11)+'q63 -30 166 -56','none',i%3===0?'#528688':'#35434e',2));
const interior=(accent)=>path('M0 0H960V102L737 159H222L0 110Z','#111c24','#516872',2)+path('M0 540V416L254 355H711L960 406V540Z','#17232b','#4c626d',2)+path('M0 0 230 152v202L0 540Z','#14212a','#506671',3)+path('M960 0 734 157v196L960 540Z','#15212b','#506671',3)+
  repeat(7,i=>path('M'+i*41+' '+i*28+'l'+(38-i*2)+' 14v'+(540-i*64)+'l-'+(38-i*2)+' 30Z','none','#344956',1))+
  repeat(8,i=>path('M'+(i*129)+' 540l'+(215-i*57)+' -182','none','#4a626c',1))+
  path('M70 97l92 54m636 0 96-54M98 446l105-70m552 0 108 70','none',accent,3)+
  repeat(9,i=>box(231+i*58,149,20,3,i%3===0?accent:'#567382'));
const spark=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',repeat(32,i=>group('rotate('+i*11.25+')',path('M'+(13+i%5*4)+' 0l'+(15+i%3*13)+' 0','none',i%3?'#e4ad75':'#bde0df',1+i%3))));
const wave=(x,y,s=1,colors=['#85d5d9','#f3ba83','#477f9c'])=>group('translate('+x+' '+y+') scale('+s+')',repeat(12,i=>path('M-420 '+(i*8-40)+'C-200 '+(-190+i*11)+' -92 '+(194+i*11)+' 48 '+(i*16-95)+'S262 '+(i*6-125)+' 435 '+(i*9-164),'none',colors[i%colors.length],i%4===0?3:1)));
const hex=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',path('M-34-72 39-72 75-3 37 71-39 71-78-3Z',dark,'#8cadbb',2)+repeat(4,i=>ell(0,0,17+i*9,17+i*9,'none',i%2?'#ecb171':'#899fb0'))+ell(0,0,11,11,'#e1ba86'));
const flame=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',path('M-75 65Q-166-16-62-99Q-74-33-29-42Q-50-111 17-150Q5-90 54-63Q72-47 68-100Q165-5 80 66Z','#a55745','#ffad75',2)+path('M-43 63Q-94 15-26-19Q-32 19 2 13Q-9-34 34-51Q27-13 57 16Q70 42 39 66Z','#edb675')+spark(10,-103,.6));
const mountain=(c='#273b43')=>path('M0 347 121 242 218 283 337 158 406 225 452 195 563 279 655 180 789 259 859 227 960 318V540H0Z',c,'#577379',2)+path('M0 396 159 306 266 371 439 275 504 347 645 317 726 363 894 283 960 337V540H0Z','#12202a','#304a58',2)+repeat(12,i=>path('M'+i*88+' '+(508-i%3*17)+'l42 -24 31 11','none','#4d5e60',1));
const room=(x,y,w,h,c)=>group('translate('+x+' '+y+')',box(0,0,w,h,'#101722','#495960',13)+box(8,8,w-16,h-16,c,'#83929a',7)+repeat(4,i=>path('M23 '+(26+i*15)+'h'+(w-46),'none','#344957'))+box(w*.36,-4,w*.28,12,'#ba8b5a','#dbb584',2)+box(25,h-30,39,13,'#19252c','#708991',3));
const rift=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',path('M-167 94-109-46-50-8 0-77 62-29 121-105 176-101 107 1 43 34 8 124-48 61-104 129Z','#0a0f18','#be8f86',3)+line('M-167 94-110 0-73 29-6-44 61 6 151-101','#e2a295')+line('M-110 0l-17-48 17-39M-73 29l-23 47M-6-44l6-58M61 6l30 36-38 66','#af817a')+spark(-5,-33,.51));
const smallmark=(x,y,s=1,glyph='')=>group('translate('+x+' '+y+') scale('+s+')',box(-45,-42,90,84,'#14222b','#89a3aa',15)+glyph);
const medic=(x,y,s=1)=>smallmark(x,y,s,path('M-8-28H8V-8H28V8H8V28H-8V8H-28V-8H-8Z','#a8dedb'));
const badge=(x,y,s=1)=>smallmark(x,y,s,path('M0-27 25-12 22 17 0 33-22 17-25-12Z','#29495a','#c5c6aa',2)+line('m-12 3 8 8 17-19','#e0b376'));
const signal=(x,y,s=1)=>panel(x,y,s,line('M-97-6h36l12-22 14 54 17-76 13 86 13-48 13 14h65')+repeat(5,i=>box(-93+i*28,31,16,5,i%2?'#dca669':'#6aa8b3')));
const medical=(x,y,s=1)=>group('translate('+x+' '+y+') scale('+s+')',crate(0,0,.98)+medic(-13,-12,.57)+path('M40 23q28-2 53 24','none','#8bc2cd',2));
const table=(glyph)=>path('M118 465 303 340H666L846 465 730 540H214Z',dark,'#687980',2)+path('M179 466 325 357H650L786 466 729 519H250Z','#132430','#588494',2)+repeat(11,i=>box(240+i*48,491,18,5,i%4?'#497483':'#edb372'))+glyph;
const frames={
  'cover':()=>horizon('#70a5a5')+portal(689,228,1.05,-17)+ship(446,328,1.34,-12)+path('M0 0H960V27H0ZM0 513H960V540H0Z','#080b11'),
  'event-p01':()=>ship(258,389,.68,-3)+crate(684,219,1.43)+crate(820,185,.49)+path('M338 343Q507 438 644 242','none','#82a6a6',2),
  'event-p02':()=>wave(420,243,1.1)+ship(531,360,.99,-20)+ell(521,244,225,171,glow),
  'event-p03':()=>ship(530,314,1.48,-9)+spark(492,263,.8)+gear(745,408,.7)+path('M645 360l-111-53-33-38','none','#e3b585',3),
  'event-p04':()=>interior('#86cdd4')+wave(468,325,.74)+medic(505,244,1.3)+ell(501,285,220,123,glow),
  'event-p05':()=>interior('#e4bb80')+signal(629,200,.78)+medical(390,370,1.27)+path('M264 356l47-47h127l101 107','none','#7dbabf',4),
  'event-p06':()=>ship(640,254,1.46,12)+rift(577,268,.61)+crate(345,391,.8)+gear(410,381,.39),
  'event-p07':()=>station(675,219,.93)+crate(297,315,1.2)+medical(460,385,.8)+ship(259,416,.66,3),
  'event-p08':()=>interior('#7dbbc0')+signal(534,227,1.28)+antenna(290,344,.93)+wave(519,187,.55),
  'event-p09':()=>pod(584,237,1.8)+crate(314,331,.86)+ship(786,390,.61,15),
  'event-p10':()=>station(603,245,1.64)+ship(464,329,.84,-11)+spark(642,320,.82),
  'event-n01':()=>wave(478,239,1.14,['#9a8dcb','#b4d7e6','#886d9b'])+bolt(721,248,1.1)+ship(405,359,.96,-17),
  'event-n02':()=>interior('#e9b46f')+path('M146 153H589Q674 153 674 251v41','none','#7792a2',31)+path('M146 148H589Q674 148 674 251','none','#9fb5bd',5)+droplet(674,354,.87)+droplet(620,389,.38)+signal(359,303,.57),
  'event-n03':()=>interior('#f2ac75')+panel(480,269,1.15)+bolt(457,259,.84)+spark(541,224,1.08)+crate(707,375,.74),
  'event-n04':()=>interior('#d9a77f')+box(342,112,267,300,dark,'#88a4b0',18)+box(371,136,208,218,'#14212b','#7da4ad',14)+medical(488,254,.91)+line('M390 163l61 75-23 15 72 64 39-53 28 14','#c4f1f0')+box(442,381,74,7,'#bd7160'),
  'event-n05':()=>ship(486,305,1.35,-14)+repeat(11,i=>group('translate('+(147+i*62)+' '+(82+i%3*102)+') rotate(-23)',path('M0 0L42 11 10 16-19 11Z','#79939f')+line('M0 10h-83','#506d79')))+spark(598,272,.72),
  'event-n06':()=>interior('#e5a56e')+bolt(474,218,1.5)+spark(465,306,1.37)+line('M210 404l163-50 67 27h158l158 38','#788e9a'),
  'event-n07':()=>horizon('#87aba7')+portal(664,221,1.55,20)+wave(472,254,1.05,['#94bd72','#93bfd3','#537d7c'])+ship(421,356,.91,-9),
  'event-n08':()=>interior('#bd987a')+table(gear(502,303,1.35)+rift(519,300,.54)+spark(546,272,.6)),
  'event-n09':()=>interior('#f7ab72')+crate(306,308,1.25)+crate(658,323,1.07)+flame(503,326,1.27)+spark(476,200,1.11),
  'event-n10':()=>ship(494,298,1.58,-21)+rift(519,296,1.16)+repeat(7,i=>crate(523+i*31,295+(i%3)*49,.15)),
  'event-d01':()=>ship(633,272,1.32,22)+antenna(362,294,.9)+signal(615,409,.47),
  'event-d02':()=>interior('#e0b071')+table(gear(371,304,.95)+droplet(609,293,1.02)+line('M456 294h92m-17-8 17 8-17 8')),
  'event-d03':()=>interior('#83bdac')+pod(349,257,.92)+pod(656,257,.92)+medic(503,310,1.36)+box(448,375,111,8,'#ca966c'),
  'event-d04':()=>interior('#d0a074')+table(panel(491,295,1.2,ell(0,-21,18,17,'none','#aeb6b0')+box(-33,-9,66,34,'#18242c','#879b9c',4))),
  'event-d05':()=>interior('#d8aa6d')+table(hex(494,298,1)+pod(319,244,.48)+pod(671,244,.48)),
  'event-d06':()=>interior('#7ca9af')+pod(552,260,1.6)+crate(303,381,.61)+ell(551,389,126,22,glow),
  'event-d07':()=>interior('#b68b83')+table(panel(327,298,.73)+panel(639,298,.73)+hex(484,369,.48)),
  'event-d08':()=>interior('#8193a6')+table(antenna(477,299,.9)+crate(664,356,.73)+line('M331 255l-41 33 40 32')),
  'event-d09':()=>interior('#939aa8')+pod(507,260,1.23)+repeat(8,i=>box(372+i*32,146,7,230,'#46565f','#87929a'))+medical(675,379,.66),
  'event-d10':()=>interior('#e4b275')+table(hex(499,275,.89)+panel(303,349,.55)+panel(683,349,.55)+droplet(503,428,.41)),
  'event-d11':()=>interior('#84add0')+signal(472,237,1.28)+portal(663,349,.69,15)+gear(287,368,.55),
  'event-d12':()=>interior('#b3b0a3')+portal(479,240,1.28,5)+table(repeat(4,i=>panel(312+i*116,388,.41))),
  'event-d13':()=>interior('#d9907d')+table(droplet(481,265,.97)+repeat(5,i=>smallmark(328+i*76,368,.52,ell(0,0,11,11,'#8faeb8')))),
  'event-d14':()=>station(685,213,1.13)+ship(336,344,.85,-10)+panel(670,386,.62,droplet(-46,-4,.4)+medic(43,-5,.43)),
  'event-d15':()=>interior('#9a92b1')+table(crate(401,318,.81)+hex(599,294,.84)),
  'event-s01':()=>interior('#a28fb6')+portal(485,225,1.38)+pod(471,322,.91)+ell(488,346,175,38,glow),
  'event-s02':()=>portal(483,247,1.68,-7)+ship(578,320,.89,-15)+group('translate(960 488) scale(-1 -1)',ship(578,320,.89,-15),'opacity=".42"'),
  'event-s03':()=>interior('#dba975')+crate(468,309,1.35)+droplet(467,216,.63)+signal(732,380,.53),
  'event-s04':()=>ship(334,330,1.01,-20)+ship(774,236,.93,168)+line('M564 265l-141 28','#eaa273')+line('M593 247l-179 19','#d98f7c')+spark(398,283,.76),
  'event-s05':()=>station(688,234,1.33)+ship(334,350,.90,-14)+panel(631,384,.59,droplet(-45,-9,.45)+droplet(42,-9,.63)),
  'event-s06':()=>interior('#84c5c6')+table(panel(363,300,.76,hex(0,-3,.58))+panel(613,300,.76,hex(0,-3,.58))+line('M444 389h108')),
  'event-s07':()=>ship(506,302,1.52,-12)+rift(576,254,.89)+wave(468,239,.91,['#8d7397','#c58a86','#5c708e']),
  'event-s08':()=>interior('#91b1af')+table(panel(481,307,1.02,hex(0,-8,.57))+repeat(3,i=>box(371+i*98,409,29,5,'#d0a278'))),
  'event-s09':()=>interior('#e5b583')+badge(483,239,1.66)+table(repeat(4,i=>box(330+i*88,424,44,6,'#7b9da7'))),
  'event-s10':()=>interior('#e18b76')+medic(320,262,1.33)+gear(646,262,.87)+bolt(481,234,.44)+table(line('M370 387h225','#8fb0bb')),
  'intro-1':()=>horizon('#769faa')+ship(474,303,1.54,-8)+ell(702,207,179,93,glow),
  'intro-2':()=>portal(628,229,1.83,-20)+wave(522,302,.84)+ship(374,379,.93,-27),
  'outro-1':()=>horizon('#b3d4d1')+ship(390,314,1.07,-17)+ell(739,201,223,174,glow),
  'outro-2':()=>ship(437,304,1.16,6)+droplet(713,331,.68)+line('m686 356 54-51','#cc8973'),
  'outro-3':()=>ship(519,286,1.53,13)+rift(540,277,1.03)+spark(494,355,.83),
  'outro-4':()=>interior('#738d9c')+repeat(3,i=>pod(295+i*185,285,.93))+box(160,392,640,8,'#526772'),
  'outro-5':()=>station(662,220,1.36)+ship(346,339,.78,-8)+panel(563,398,.55,line('M-77-2H77','#dc987e')),
};
export const illustrationIds=new Set(Object.keys(frames));
export function scene(id,label) {
 const h=id.startsWith('event-n')||id==='outro-3'?['#ce8f77','#3c303a']:id.startsWith('event-d')?['#deaa72','#283540']:id.startsWith('event-s')?['#b085ad','#23344b']:['#91c7c7','#28455a'];
 return svg(960,540,label,grads(...h)+box(0,0,960,540,'url(#sky)')+ell(585,199,314,246,glow)+frames[id]()+repeat(18,i=>path('M'+(27+i*51)+' '+(480+(i*23)%40)+'l'+(5+i%9)+' -1','none','#95a9ad',.6))+path('M0 0h960v10H0Zm0 530h960v10H0Z','#05070d'));
}
const portraits=[
 // uniforme scura, luce, pelle, mezzotono, capelli, conformazione e dettagli specifici
 ['#4b2734','#a25158','#d29879','#8b594f','#2b262d',-5,0,'M-94-35q2-118 91-120 94 0 101 108l-38-33-10-37q-44 35-131 36Z','M-51 49q46 37 97-1l-11 38q-41 37-77 0Z'],
 ['#492a30','#a76465','#a76550','#67464a','#171a23',7,-4,'M-94-23q-9-83 43-117 66-40 133 15l21 49-33 10-19-40q-69 27-118 30Z','M-87-23q-20 34-7 69l22-1-2-75Z'],
 ['#493721','#ae8254','#d49a69','#8e5e47','#262224',-2,10,'M-96-31q-15-107 69-124 85-24 124 59l-20 47-8-42-34-5q-45 21-105 23Z','M-60 52q54 40 112-7l-6 44q-52 36-92 3Z'],
 ['#253c45','#508999','#915b4d','#563c47','#171923',2,-3,'M-103-22q-9-111 60-131 124-25 145 76l-20 67-19-70-33-34q-51 49-111 26Z','M74-29h17l8 45-10 26-13-3-7-28Z'],
 ['#483c26','#b58c54','#be8b71','#7b574e','#3a2f28',-7,1,'M-95-27l9-69 24-37 47-17 68 11 33 36 11 60-30-28-18-32-109 25Z','M-61 20l39 33m30-115 18 42'],
 ['#253b43','#568795','#dfa88c','#9c665f','#352638',2,3,'M-103-9q-21-83 20-132 40-47 84-29 86-3 100 79l-9 68-29-44-11-43q-45 31-133 41Z','M-80 54q19 45 38 62l-39-5-23-54Z'],
 ['#3d3b31','#929180','#b98668','#7b5c55','#242834',8,-10,'M-94-23q-9-93 54-122 71-35 133 33l8 74-31-32-15-39q-45 34-132 32Z','M69-24l8 17m-23 51 9-9']
];
const rankMarks=[
 'M-17 9 0-12 17 9M-14 17 0 0 14 17',
 'M-15 12 0-9 15 12',
 'M-14 11 0-12 14 11ZM0-12v24',
 'M0-14v29m-12-19q12-12 24 0m-16-8q16-14 32 0',
 'M0-15l14 7-5 17-9 8-9-8-5-17Z',
 'M-13 0h26M0-13v26',
 'M-10-2h20m-16 9h12'
];
export function portrait(index,label){
  const [un,light,skin,shade,hair,shift,face,haircut,extra]=portraits[index];
  const body=path('M42 676l29-119 68-81 85-37 34-32h120l39 34 79 32 72 77 30 126v124H42Z',un,'#8596a0',2)+
    path('M76 667l17-88 50-72 99-50 47 64-37 50-60 45-13 184H42Z',un,'#84909b',2)+
    path('M399 450l92 54 74 78 24 122 9 96H422l-12-184-55-41-55-52Z',un,'#63757d',2)+
    path('M88 595l48-55 74-28 25 29-78 31-48 61m422-40-50-55-63-31-24 34 71 30 50 53','none',light,8)+
    path('M245 514l39 36-24 86 31 164h70l27-166-30-92 47-30-33-71H270Z','#1b222a','#7f909a',2)+
    path('M275 543l47 58 47-57m-47 57v199','none','#798891',2)+
    box(93,676,107,9,light)+box(439,676,106,9,light)+
    path('M220 633l-14 35 18 48 42-1m159-82 14 35-18 48-37-4','none','#81909b',1.8)+
    repeat(48,i=>path('M'+(82+(i*83)%469)+' '+(525+(i*37)%255)+'l'+(3+i%10)+' '+(i%4-2),'none',i%3===0?light:'#7a7c7d',.9));
  const chin=107+face;
  const facial=group('translate('+(320+shift)+' 308) scale(1.13)',
    path('M-54 70l-3 66 44 31 48-3 28-29-7-65Z',shade,'#9b8b85',2)+
    path('M-84-30q-29-17-24 22l13 42 13 3m164-67q29-17 24 22L95 34l-13 3',skin,shade,2)+
    path('M-93-58q12-91 93-91 80 0 93 91l-6 83-19 40-30 30-35 '+(chin-95)+'-38-12-32-30-19-40Z','url(#skin)','#a39c9b',2)+
    path('M-82-73q40-43 92-47l-28 45-28 46-31 80-13-29Z',shade,'none')+
    path('M39-85Q70-49 57-3L26-8 9-53ZM17 14l46 5-11 37-23 26-15-5 24-30Z',skin)+
    path(haircut,hair,'#636a70',1.6)+
    repeat(15,i=>path('M'+(-79+i*10)+' '+(-99-i%4*5)+'q'+(12-i%5*2)+' -29 '+(i%7*4)+' -29','none',i%3?'#5c5960':'#838080',.8))+
    path('M-68-22q27-15 52 2m32-2q25-13 51-3','none',hair,6)+
    path('M-66-7q26-16 47 2-23 13-47-2Zm86 1q22-18 45-4-15 15-45 4Z','#738c93','#28242b',2)+
    ell(-43,-9,7,8,'#24353c')+ell(44,-10,7,8,'#263941')+ell(-41,-11,2,2,'#d9ece7')+ell(46,-12,2,2,'#d9ece7')+
    path('M1-36-14 28 3 35 20 25M-24 57q30-11 58 1-24 15-52 1m5 17q21 6 36-1','none','#624147',3)+
    path(extra,index===0||index===2||index===5?hair:'none',index===4?'#bfa488':'#5f5557',2)+
    repeat(16,i=>path('M'+(-74+(i*31)%144)+' '+(11+(i*13)%49)+'q3 1 5 0','none','#c99d8b',.65))+
    (index===2?path('M-72-9h56l9 23h-44l-21-19Zm83 0h57l-14 23H22Z','none','#a0bec4',3):'')+
    (index===3?box(75,-28,19,45,'#294c5b','#9eb1b9',5):'')+
    (index===5?path('M-68-11h54v23h-44Zm81 0h55L56 12H13Zm-27 4h27','none','#8fa1a4',2):''));
  return svg(640,800,label,grads('#9bc4c2','#2b4553')+
    '<defs><linearGradient id="skin"><stop stop-color="'+shade+'"/><stop offset=".58" stop-color="'+skin+'"/><stop offset="1" stop-color="'+shade+'"/></linearGradient></defs>'+
    box(0,0,640,800,'url(#sky)')+ell(390,251,322,309,glow)+
    repeat(5,i=>path('M'+(i*143)+' 0l38 800','none','#596975',1))+
    path('M22 182H618M26 651H617','none','#51636f',3)+box(510,146,67,5,'#c38d70')+
    body+facial+smallmark(433,574,.60,path(rankMarks[index],'none','#e1b976',3))+
    smallmark(155,637,.38,path('M-22 8h44m-35-9h26','none','#b8c7c7',2)));
}
const dungeonTint=['#5fbbb9','#a3ac82','#dbaf79','#a9cd93','#c58a79'];
export function dungeon(index,label){
 const tint=dungeonTint[index];
 const floors=[
  ()=>repeat(9,i=>path('M'+(38+i*108)+' 38v460M39 '+(57+i*51)+'H920','none','#40555e',2))+repeat(8,i=>box(74+(i*137)%808,62+(i*69)%371,32,14,'#1b2e35',tint,2)),
  ()=>repeat(16,i=>group('translate('+((i*183)%1014-24)+' '+((i*113)%480+30)+') rotate('+(i*31)+')',path('M-67-18-53-49 19-44 54-4 31 28-21 45-61 26Z',i%2?'#293b39':'#33443b','#586a52',2)+path('M-40-24-15-39 16-33 31-18','none',tint))),
  ()=>repeat(12,i=>group('translate('+((i*233)%960)+' '+((i*131)%485+28)+') rotate('+(i*23)+')',box(-55,-26,110,52,'#34392e','#8d8160',5)+box(-48,-19,96,38,'none','#5a6350',4)+path('M-39-4h23l11-8 13 15 4-9h27','none',tint))),
  ()=>repeat(11,i=>group('translate('+((i*141)%960)+' '+((i*97)%486+22)+')',box(-29,-18,58,39,'#294138','#648973',5)+ell(0,0,19,13,'#6b956a','#b5ce8e')+ell(0,0,8,7,'#233d39'))),
  ()=>repeat(8,i=>group('translate('+((i*149)%930+18)+' '+((i*89)%500+22)+') rotate('+(i*29)+')',rift(0,0,.24)+box(-35,-15,70,30,steel,tint,2)))
 ];
 const coords=[
  [[68,67,204,120],[345,107,259,139],[678,51,196,126],[109,337,208,122],[581,331,281,129]],
  [[94,86,170,104],[359,203,230,149],[676,61,195,166],[119,374,207,100],[662,358,201,125]],
  [[75,102,178,147],[379,62,204,171],[704,83,166,151],[139,376,193,96],[592,333,238,136]],
  [[77,91,209,127],[394,158,181,137],[659,64,233,163],[151,357,204,110],[628,350,195,116]],
  [[66,65,215,154],[391,113,179,161],[650,112,208,111],[138,360,219,104],[602,354,260,131]]
 ][index];
 const centers=coords.map(([x,y,w,h])=>[x+w/2,y+h/2]);
 const corridors=[[0,1],[1,2],[0,3],[1,4],[4,2]].map(([a,b])=>{
  const [ax,ay]=centers[a], [bx,by]=centers[b], cx=(ax+bx)/2, d='M'+ax+' '+ay+'H'+cx+'V'+by+'H'+bx;
  return path(d,'none','#10171e',47)+path(d,'none','#41535a',33)+path(d,'none',tint,2);
 }).join('');
 const custom=[
  (w,h)=>repeat(5,i=>box(w-48,23+i*13,29,7,'#526e7b',tint,2)),
  (w,h)=>repeat(4,i=>ell(w-35-i*12,36+i*11,9+i*2,8,'#4e7766',tint)),
  (w,h)=>repeat(4,i=>box(w-39-i*11,27+i*14,22,12,'#666149',tint,2)),
  (w,h)=>repeat(4,i=>ell(w-34-i*12,30+i*18,11,7,'#588479',tint)),
  (w,h)=>repeat(4,i=>group('rotate('+(i*7)+' '+(w-42)+' '+(24+i*17)+')',box(w-61,20+i*17,42,11,steel,tint,1)))
 ][index];
 const rooms=coords.map(([x,y,w,h])=>room(x,y,w,h,['#283b43','#2e453c','#3d4236','#214039','#3d373b'][index])+group('translate('+x+' '+y+')',custom(w,h))).join('');
 return svg(960,540,label,grads(tint,'#2d4148')+box(0,0,960,540,'url(#sky)')+floors[index]()+corridors+rooms+
  path('M29 79V29h56m787 0h60v51m0 391v42h-60m-787 0H29v-42','none',tint,3));
}
const icons=[
 s=>ship(48,52,.133,-10),s=>group('translate(47 49) scale(.8)',elPerson())+ell(32,32,9,11,'#98c2c3')+ell(64,34,8,10,'#7ca4ab')+path('M14 72q0-24 18-21 13-2 17 11 4-15 17-13 17 0 18 23Z','#527d8b','#afcad0',2),
 s=>path('M20 53 24 32 36 17 63 17 76 34 77 56 60 74 57 62 47 79 39 61 34 75Z','#898562','#ddd7a4',2)+ell(35,47,5,7,'#151921')+ell(60,47,5,7,'#151921'),
 s=>path('M13 57 19 30 32 35 38 16 61 16 69 36 78 30 84 54 62 78 54 68 48 84 39 67 31 78Z','#7e5256','#e9b69e',2)+path('M28 42l13 7m15 0 14-7','none','#e9bc86',4),
 s=>ell(48,48,28,28,'#384149','#aab4bc')+path('M26 69 70 27','none','#d2a17e',7),s=>path('M23 77V24h30v53m-6-29h31m-13-10 13 10-13 10','none','#a2d4d2',6),
 s=>path('M22 38h52L67 73H30Zm-2-1 8-15h40l8 15m-38 13h20','none','#e2b27a',5),
 s=>path('M26 70 67 28l10-8-3 18-39 44-5-5-8 5-7-7 5-8Z',steel,'#b8cbd0',2),
 s=>path('M48 18 74 31l-5 30-21 20-20-20-6-29Z',steel,'#adc7c8',2)+path('m38 50 8 8 14-20','none','#b8d5d6',4),
 s=>path('M28 39 48 18l21 21-21 38Z','#416786','#badbdf',2)+path('M28 39h41m-41 0 20 38 7-38-7-21','none','#d8bc93',2),
 s=>droplet(48,47,.51),s=>gear(48,48,.43),s=>medic(48,48,.74)
];
export function icon(index,label) {
 return svg(96,96,label,grads('#8acfcb','#293c41')+box(2,2,92,92,'url(#sky)','#516771',15)+icons[index]());
}
