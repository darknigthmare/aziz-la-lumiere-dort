(function(root,factory){const data=factory();if(typeof module==='object'&&module.exports)module.exports=data;if(root)root.AZIZ_DATA=data;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const VERSION='1.2.0';
  const DIFFICULTIES={
    exploration:{name:'Exploration',description:'Indices précoces, ressources généreuses et pression progressive.',enemySpeed:.72,enemySense:.78,damage:.58,wake:.68,battery:.7,director:.72,resourceGain:1.28,checkpointRecovery:1,hints:true},
    expedition:{name:'Expédition',description:'Équilibre recommandé entre enquête, lumière et survie.',enemySpeed:1,enemySense:1,damage:1,wake:1,battery:1,director:1,resourceGain:1,checkpointRecovery:.72,hints:true},
    eclipse:{name:'Éclipse',description:'Présences attentives, faisceau instable et ressources comptées.',enemySpeed:1.2,enemySense:1.22,damage:1.32,wake:1.28,battery:1.22,director:1.25,resourceGain:.72,checkpointRecovery:.45,hints:false}
  };
  // strike : durée du geste, distance où il commence, portée du coup, temps à découvert ensuite.
  const THREATS={
    ushabti:{name:"Ouchebti",color:'#a88d64',speed:.62,sense:6.4,hearing:4,damage:8,health:45,light:25,strike:{wind:.7,from:.55,reach:.72,rest:.9},behavior:'immobile sous le faisceau',lesson:'Il s’arrête dès que la lumière le touche. Gardez-le éclairé pour passer.'},
    scarabs:{name:"Scarabées de l’éclipse",color:'#303333',speed:1.12,sense:7.2,hearing:5,damage:5,health:24,light:38,strike:{wind:.45,from:.55,reach:.7,rest:.6},behavior:'draine la lampe et fuit la lampe portative',lesson:'Ils boivent votre huile et fuient le cône de la lampe. Éclairez-les de face.'},
    jackal:{name:"Chacal du Seuil",color:'#73382c',speed:1.34,sense:4.4,hearing:12,damage:14,health:82,light:10,strike:{wind:.55,from:.6,reach:.85,rest:.9},behavior:'remonte les bruits récents',lesson:'Il suit le bruit. Marchez, taisez-vous et changez de chemin.'},
    scribe:{name:"Scribe sans visage",color:'#d6cbb3',speed:.76,sense:8.2,hearing:3,damage:10,health:58,light:18,strike:{wind:.6,from:.55,reach:.72,rest:.8},behavior:'avance seulement dans les angles morts',lesson:'Il n’avance que lorsque vous détournez le regard.'},
    veiled:{name:"Enfant sous le voile",color:'#d9d5cc',speed:.58,sense:7.4,hearing:7,damage:7,health:42,light:28,strike:{wind:.8,from:.55,reach:.72,rest:.9},behavior:'imite Aziz et exige le contre-signal',lesson:'Il prend la voix d’Aziz. Si la vignette dit « IL SE TAIT », gardez le silence ou envoyez le signal.'},
    pharaoh:{name:"Pharaon sans Aube",color:'#bd7145',speed:.7,sense:12,hearing:12,damage:20,health:240,light:14,strike:{wind:1.05,from:1,reach:1.3,rest:2.4},behavior:'invulnérable avant les miroirs',lesson:'Rien ne le blesse avant les quatre miroirs. Ensuite, attirez-le dans le rayon ou esquivez son coup : son ombre s’ouvre.'}
  };
  const ARCHIVES=[
    ['registre','Le registre de l’expédition','Dix-neuf porteurs sont entrés dans la vallée. Le registre n’en prévoit que dix-huit au retour.'],
    ['cuivre','Le disque de cuivre','Le soleil gravé possède un centre mobile. Une ombre y tourne à rebours.'],
    ['aziz-lettre','Lettre du contremaître','Aziz garde la lampe depuis trois nuits. Un enfant lui parle depuis la lentille.'],
    ['trois-signaux','La règle des trois signaux','Soleil. Silence. Soleil. La lumière véritable ne répond jamais deux fois pareil.'],
    ['lentille','La lentille fêlée','Le verre conserve une chaleur humaine malgré un siècle sous terre.'],
    ['reflet','Le reflet absent','Le relevé montre quatre explorateurs. Le miroir n’en rend que trois.'],
    ['nom-raye','Le nom rayé','Le souverain fut privé de nom afin qu’aucun dieu ne le reconnaisse au matin.'],
    ['conduit-sept','Conduit numéro sept','Toute phrase criée revient avec une syllabe supplémentaire. La gravure ordonne les pierres : Soleil, Souffle, Silence. Le code du projecteur est un autre rituel.'],
    ['scribe','L’encre du Scribe','Les signes disparaissent lorsque personne ne les regarde.'],
    ['cerf-volant','Le cerf-volant rouge','Aziz se rappelle une cour, du vent et une ficelle coupée.'],
    ['chambre-retournee','La chambre retournée','Le plafond reproduit le temple, sauf une porte qui n’existe pas.'],
    ['berceuse','La berceuse sans bouche','La mélodie s’interrompt chaque fois qu’Aziz ouvre les yeux.'],
    ['cinq-pas','Les cinq pas','I, III, V, II, IV. Le soleil ne se lève pas en ligne droite sous terre.'],
    ['masque','Le masque fendu','L’intérieur du masque porte les traits d’un enfant endormi.'],
    ['pylones','Les pylônes d’aube','Chaque erreur offre au palais une minute de nuit supplémentaire.'],
    ['decret','Le décret sans aube','Que sa tombe ne voie ni Rê, ni lune, ni feu.'],
    ['derniere-page','Dernière page','Quand Aziz répond trop vite, n’obéissez pas. Écoutez le rythme.'],
    ['contre-jour','Le contre-jour','Une lumière assez vive peut cacher mieux que l’obscurité.']
  ].map((a,i)=>({id:a[0],chapter:Math.floor(i/3),title:a[1],text:a[2]}));
  const ACHIEVEMENTS=[
    ['premiere_lumiere','Première lumière','Envoyer votre premier signal.'],['sans_cri','À voix basse','Finir un chapitre sans appeler Aziz.'],
    ['intouchable','Aucune main sur vous','Finir un chapitre sans dégâts.'],['angle_parfait','Angle parfait','Aligner tous les miroirs sans erreur.'],
    ['sans_flash','À l’ancienne','Finir un chapitre sans flash.'],['archiviste','Archiviste de l’aube','Trouver les 18 archives.'],
    ['confiance','Je te crois','Atteindre 80 de confiance.'],['aube','L’Aube véritable','Obtenir la meilleure fin.'],
    ['quatre_fins','Quatre visages','Découvrir les quatre fins.'],['eclipse','Sous l’éclipse','Terminer en difficulté Éclipse.'],
    ['survivant','Encore debout','Survivre avec moins de 10 santé.'],['veille','Reste avec moi','Réanimer Aziz à trois reprises.'],
    ['cartographe','Sous chaque pierre','Visiter les six chapitres.'],['miroir','Soleil — Silence — Soleil','Utiliser le signal dix fois.'],
    ['collection','Mémoire intacte','Importer une sauvegarde valide.'],['fin_campagne','La lumière dort','Terminer la campagne.']
  ].map(a=>({id:a[0],title:a[1],description:a[2]}));
  // Répliques d’Aziz autour du sommeil. Les murmures suivent les chapitres.
  const SLEEP={
    murmurs:['…dix-neuf porteurs… je n’en compte que dix-huit…','…mon reflet… il a lâché la manivelle avant moi…','…qui répète mon nom, en bas ?…','…le cerf-volant… ne lâche pas la ficelle…','…un, trois, cinq… encore cinq minutes…','…il me demande de poser la lumière…'],
    caught:['Hein ? Oui… la lumière. Je la tiens.','Je ne dormais pas. Je… réfléchissais.','La manivelle est si lourde. Parle-moi encore.'],
    woken:['La lumière ! Pardon… pardon. Elle revient.','J’ai rêvé qu’un enfant tenait la lampe à ma place.','Combien de temps ? Tu es encore là ? Réponds !'],
    alone:'J’ai dormi… Pourquoi ne m’as-tu pas appelé ?'
  };
  const ENDINGS={
    true_dawn:{title:"L’Aube véritable",text:"Vous remontez le long du rayon. Là-haut, Aziz répond au dernier signal dans le rythme convenu, puis lâche enfin la manivelle : le matin est assez clair pour deux."},
    guardian:{title:'Le Gardien',text:"Aziz tient encore la manivelle, au bord du puits, et vous tenez le dernier miroir pour que son rayon ait où finir. Bien plus tard, une lampe s’allume sous le sable lorsqu’il prononce votre nom."},
    false_light:{title:'La Fausse lumière',text:"Vous remontez vers une lumière plus vive que la sienne. Aziz vous attend dehors, souriant ; derrière lui la manivelle tourne seule, et son ombre est restée dans le temple."},
    eternal_sleep:{title:'Le Sommeil éternel',text:"Là-haut, Aziz s’endort avant le dernier signal et la manivelle s’arrête. Une lumière noire rend au Pharaon une silhouette d’enfant. Sans rayon, le chemin du retour n’existe plus."}
  };
  const CHAPTER_SPECS=[
    {id:'noms',title:'I. La Chambre des noms',objective:'Charger les deux sceaux solaires',target:2,kind:'seal',interactives:15,enemies:['ushabti','ushabti','scarabs'],mechanic:'channel',hint:'Suivez le rayon d’Aziz jusqu’au sceau qu’il touche. En mode Focalisé, restez près de lui pendant sa charge.',intro:'Gizeh, novembre 1926. La porte s’est refermée. Au-dessus, Aziz tient encore la manivelle du projecteur.',objectiveLabels:['Sceau du levant','Sceau du couchant'],inscriptions:['Dix-neuf ombres ont franchi le seuil.','Le disque central tourne à rebours.']},
    {id:'miroirs',title:'II. La Galerie des miroirs',objective:'Aligner les quatre miroirs de l’aube',target:4,kind:'mirror',interactives:15,enemies:['ushabti','scarabs','jackal'],mechanic:'align',targets:[2,0,3,1],hint:'Chaque miroir renvoie le rayon vers le suivant. Le Balayage révèle son orientation; le mode Focalisé fait pivoter le cuivre.',intro:'Le temple détourne la lumière dans une galerie de cuivre noirci.',objectiveLabels:['Miroir du chacal','Miroir du roseau','Miroir du scarabée','Miroir de l’ibis'],inscriptions:['Le roseau cherche le nord ; chaque reflet garde sa direction.','Quatre visages, une seule aube.']},
    {id:'voix',title:'III. Le Puits des voix',objective:'Sceller les trois pierres dans le bon rythme',target:3,kind:'echo',interactives:15,enemies:['scarabs','jackal','scribe'],mechanic:'sequence',sequence:[2,0,1],hint:'La gravure ordonne les pierres : Soleil, Souffle, Silence.',intro:'Chaque mot remonte des conduits avec une syllabe étrangère.',objectiveLabels:['Pierre du souffle','Pierre du silence','Pierre du soleil'],inscriptions:['Le soleil ouvre la voie. Le souffle le suit ; le silence la referme.','Écoutez le vide entre deux syllabes.']},
    {id:'dormeurs',title:'IV. La Chambre des dormeurs',objective:'Rendre quatre souvenirs à Aziz',target:4,kind:'memory',interactives:15,enemies:['ushabti','scribe','veiled'],mechanic:'response',recollections:['Un enfant jouait sous le jasmin pendant qu’Aziz comptait les porteurs. Il était le dix-neuvième.','Aziz a coupé la ficelle pour rattraper l’enfant. Le vent a gardé le cerf-volant ; le puits a gardé l’enfant.','La berceuse n’était pas pour Aziz. Le Pharaon sans nom l’a apprise, pour qu’il éteigne lui-même la lumière.','Trois nuits à la manivelle pour éclairer le puits. Aziz ne garde pas la lumière : il cherche quelqu’un.'],replies:['Le jasmin… il comptait avec moi.','J’ai coupé la ficelle. J’ai vu ses mains lâcher.','Ce n’est pas ma mère qui chante en bas.','Laisse-la brûler. Il la verra.'],hint:'Révélez un souvenir en Balayage, puis appelez Aziz avant que l’écho ne le déforme.',intro:'Aziz ne répond plus. Le temple a retourné ses souvenirs contre lui.',objectiveLabels:['La cour au jasmin','Le cerf-volant rouge','La voix de sa mère','La première lampe'],inscriptions:['Un souvenir reconnu ne peut plus mentir.','Ne répondez jamais à la voix sans souffle.']},
    {id:'palais',title:'V. Le Palais sous le soleil',objective:'Activer les cinq pylônes dans l’ordre',target:5,kind:'pylon',interactives:15,enemies:['jackal','scribe','veiled','scarabs'],mechanic:'sequence',sequence:[0,2,4,1,3],hint:'L’ordre du relevé est I, III, V, II, IV. Une erreur réveille tout le palais.',intro:'Cinq pylônes attendent les pas I, III, V, II, IV.',objectiveLabels:['Pylône I','Pylône II','Pylône III','Pylône IV','Pylône V'],inscriptions:['Le soleil souterrain ne se lève pas en ligne droite : suivez la rainure de cuivre, elle prend la couleur du pylône qui l’attend.','Chaque faute offre une minute à la nuit.']},
    {id:'trone',title:"VI. Le Trône de l’aube absente",objective:'Aligner les quatre miroirs et bannir le Pharaon',target:4,kind:'finalMirror',interactives:14,enemies:['ushabti','jackal','scribe','veiled','pharaoh'],mechanic:'align',targets:[1,3,0,2],hint:'Seul un lien stable en mode Focalisé peut ouvrir les quatre contre-jours.',intro:'Le souverain interdit attend dans une salle qui n’a jamais vu le soleil.',objectiveLabels:['Contre-jour d’est','Contre-jour d’ouest','Contre-jour du ciel','Contre-jour du nom'],inscriptions:['Le roi sans nom ne possède aucune ombre.','La lumière la plus vive sait aussi mentir.'],finale:true}
  ];

  function rng(seed){let s=seed>>>0;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};}
  /* Plans dessinés à la main, une architecture par chapitre.
   * # mur, O colonne, ~ bassin, G gardien, T sarcophage, J vases · @ départ, X sortie
   * 1-5 objectifs, A-C archives, o huile, f magnésium, b cloche, i inscription, d seuil, v-z menaces
   * W margelle du Puits des voix, d’où partent trois conduits
   * s herse d’ombre : elle ferme un passage jusqu’à ce que le rayon d’Aziz la traverse.
   * Entrées, sorties, dimensions et identifiants restent ceux des sauvegardes v1.2.0. */
  const PLANS={
    noms:[
      '#######################',
      '#@......#.........#..A#',
      '#.......#..O...O..#...#',
      '#...i...d.............#',
      '#.......#..O...O..#...#',
      '#..O.O..#.........#.f.#',
      '#.......####...####...#',
      '###.######.......###.##',
      '#......#.........#....#',
      '#.b....O.~~~~~~~.O..1.#',
      '#......O.~~~~~~~.O....#',
      '####s###.~~~G~~~.###.##',
      '#......O.~~~~~~~.O....#',
      '#..2...O.~~~~~~~.O..v.#',
      '#......#.........#....#',
      '#.w....###..O..###..o.#',
      '##s#####.........####O#',
      '#...#....O...O....#...#',
      '#.B.#..x.........b#.f.#',
      '#...d....O...O....s...#',
      '#...#.............#...#',
      '#.J.#..C....i.o...#.X.#',
      '#######################'
    ],
    miroirs:[
      '#########################',
      '#@..........#...........#',
      '#...i.......#..O..O..O..#',
      '#..O..O..O..............#',
      '#...........#..O..O..O..#',
      '#...........#.......1..w#',
      '####O#########O#####s####',
      '#A....#...........#....f#',
      '#.....#.~~~~~~~~~.#.....#',
      '#..4..s.~~~~~~~~~.O.....#',
      '#.....#.~~~~~~~~~.#.....#',
      '#.o...#...........#.....#',
      '##O####O....G....O####.##',
      '#.....#...........#..b..#',
      '#.....#.~~~~~~~~~.#.....#',
      '#.b.....~~~~~~~~~.s.....#',
      '#.....#.~~~~~~~~~.#.....#',
      '#....B#.....x.....#..2..#',
      '###.#######..########O###',
      '#...........ds..........#',
      '#..O..O..O...#.O..O..O..#',
      '#.3......v.#.#........o.#',
      '#..O..O..O.#.#.O..O..O..#',
      '#....f.....#C#....J...X.#',
      '#########################'
    ],
    voix:[
      '###########################',
      '#@.......#.......#.......A#',
      '#........#..O.O..#........#',
      '#..O.i....................#',
      '#........#..O.O..#..O.....#',
      '###.######.......####.#####',
      '#.......##..f..##.........#',
      '#.b.....#.......#.......1.#',
      '#......##.~~~~~.##........#',
      '#..O...#.~~~~~~~.#....O...#',
      '#........~~~~~~~..........#',
      '#.v......~~~W~~~......w...#',
      '#........~~~~~~~..........#',
      '#..O...#.~~~~~~~.#....O...#',
      '#......##.~~~~~.##........#',
      '#.....o.#.......#.o.......#',
      '###.#####...i...#######O###',
      '#.......###...###.........#',
      '#.B...........d.s....O....#',
      '#.......###...###.......f.#',
      '#..2.O...#C....#....x.....#',
      '#........#...3.#..b.....X.#',
      '###########################'
    ],
    dormeurs:[
      '#######################',
      '#@....#...#...#...#..A#',
      '#.....#.1.#.T.#.T.#...#',
      '#..i..#...#...#.o.#...#',
      '#.....##.###.###.##...#',
      '#.....d...............#',
      '#.....#..O...O...O....#',
      '##O####...............#',
      '#...#####.###s###O##O##',
      '#.T.#...#...#...#.....#',
      '#...#.T.#.w.#.2.#..T..#',
      '#.f.#...#...#...#.....#',
      '#...##.###O###s####.###',
      '#.....................#',
      '#...O..~~~~~~~~~..O.b.#',
      '#......~~~~~~~~~......#',
      '#.b.O..~~~~~~~~~..O...#',
      '#.....................#',
      '##.####.###s###.###s###',
      '#...#...#...#...#.....#',
      '#.3.#.T.#.4.#.T.#..v..#',
      '#...#.B.#...#.C.#.....#',
      '#.o.#..f#.J.#x..#.....#',
      '#...#...#...#...#...X.#',
      '#######################'
    ],
    palais:[
      '#########################',
      '#@......#.......#.......#',
      '#..O.O..#.......#..O.O..#',
      '#....i....O...O.......A.#',
      '#..O.O..#...y...#..O.O..#',
      '#.......#.......#.......#',
      '###.######.....######.###',
      '#.f...#...........#...f.#',
      '#.....#.O.O...O.O.#.....#',
      '#....1#.......3...#.....#',
      '#.........~~~~~.........#',
      '#.....#.O.~~~~~.O.#..w..#',
      '#.....#...~~G~~...#.....#',
      '#.o...#.O.~~~~~.O.#...o.#',
      '#..v......~~~~~.........#',
      '#.....#.4.......5.#.....#',
      '###.###...........###s###',
      '#.....#.....2.....#.....#',
      '#.B.O.###..d..#####.O...#',
      '#.........O...O...O.....#',
      '#.J.O.#...........#.O...#',
      '#.....#..C..x.b...#...X.#',
      '#########################'
    ],
    trone:[
      '###########################',
      '#@.......#.......#.......A#',
      '#..O..O..#..O.O..#..O..O..#',
      '#....i..........v.........#',
      '#..O..O..#..O.O..#..O..O..#',
      '#........#.......#........#',
      '####O#######OOO#######.####',
      '#....o.#...........#.f....#',
      '#......#.O.O...O.O.#......#',
      '#.2....#...........#....1.#',
      '#.....w..~~~~.~~~~.s......#',
      '#......#.~.......~.#......#',
      '#......#.~.G...G.~.#....x.#',
      '###.####.~...z...~.####O###',
      '#......#.~.O...O.~.#......#',
      '#.f....#.~.......~.#....o.#',
      '#........~~~~.~~~~........#',
      '#......#...........#......#',
      '#.B....#.O.O.d.O.O.#..J...#',
      '####s####O#O#O#O#O####O####',
      '#.........O.....O.........#',
      '#.3..O................4...#',
      '#.........O.y...O....O....#',
      '#...T.....C.....b.......X.#',
      '###########################'
    ]
  };
  const DECOR={G:'guardian',T:'sarcophagus',J:'jars',W:'well'};
  const FILLERS=['oil','flash','bell','inscription','door'];
  const FILLER_LABELS={oil:'Bidon d’huile minérale',flash:'Plaque de magnésium',bell:'Cloche solaire',inscription:'Inscription relevée',door:'Seuil de repos'};
  function buildChapter(spec,index){
    const plan=PLANS[spec.id],w=plan[0].length,h=plan.length,random=rng(0xa211ce+index*739),marks=new Map();
    plan.forEach((row,y)=>[...row].forEach((mark,x)=>{if(!marks.has(mark))marks.set(mark,[]);marks.get(mark).push({x:x+.5,y:y+.5});}));
    const take=mark=>{const cell=marks.get(mark)?.shift();if(!cell)throw new Error(`Plan ${spec.id} : repère ${mark} manquant.`);return cell;};
    // 0 libre, 1 mur, 2 colonne, 3 décor plein ; l’eau reste praticable.
    const grid=plan.map(row=>[...row].map(mark=>mark==='#'?1:mark==='O'?2:DECOR[mark]?3:0));
    const water=plan.map(row=>[...row].map(mark=>mark==='~'||mark==='W'?1:0));
    const decor=Object.entries(DECOR).flatMap(([mark,type])=>(marks.get(mark)||[]).map(cell=>{
      // Une statue regarde l’espace le plus dégagé.
      const reach=[0,1,2,3].map(side=>{const dx=[1,0,-1,0][side],dy=[0,1,0,-1][side];let n=0;while(n<9&&grid[Math.floor(cell.y)+dy*(n+1)]?.[Math.floor(cell.x)+dx*(n+1)]===0)n++;return n;});
      return {...cell,type,facing:reach.indexOf(Math.max(...reach))*Math.PI/2};
    }));
    // La herse se tourne vers le passage qu’elle ferme ; les tables la décrivent ouverte, le jeu la referme.
    const gates=(marks.get('s')||[]).map(cell=>({...cell,type:'shroud',facing:grid[Math.floor(cell.y)][Math.floor(cell.x)-1]===0?0:Math.PI/2}));
    const start={...take('@'),a:0},exit=take('X'),objects=[];
    for(let i=0;i<spec.target;i++){
      const targetOrientation=spec.targets?.[i]??0;
      const orientation=(targetOrientation+1+Math.floor(random()*3))%4;
      objects.push({...take(String(i+1)),type:spec.kind,id:`${spec.id}-objective-${i+1}`,label:spec.objectiveLabels?.[i]||'Mécanisme solaire',...(spec.recollections&&{text:spec.recollections[i],reply:spec.replies[i]}),sequenceSlot:i,targetOrientation,orientation,progress:0,attempts:0});
    }
    ARCHIVES.filter(a=>a.chapter===index).forEach((a,i)=>objects.push({...take('ABC'[i]),type:'archive',id:a.id,label:a.title,archive:a}));
    const fixed=objects.length;
    for(let i=fixed;i<spec.interactives;i++){
      const type=FILLERS[(i-fixed)%FILLERS.length],flavorIndex=(i-fixed)%spec.inscriptions.length;
      objects.push({...take(type[0]),type,id:`${spec.id}-${type}-${i}`,label:FILLER_LABELS[type],text:spec.inscriptions[flavorIndex],used:false});
    }
    const enemies=spec.enemies.map((type,i)=>({...take('vwxyz'[i]),type,id:`${spec.id}-${type}-${i}`,health:THREATS[type].health,stun:0,alert:0,memory:0,state:'dormant',alive:true}));
    // Papyrus dans les angles des bassins, lotus bleus au large. Purement visuels, on les traverse.
    const wet=(x,y)=>water[y]?.[x]===1;
    water.forEach((row,y)=>row.forEach((value,x)=>{
      if(!value||grid[y][x]) return;
      const sx=wet(x-1,y)-wet(x+1,y),sy=wet(x,y-1)-wet(x,y+1),roll=(x*73+y*151+index*37)%29;
      if(sx&&sy) decor.push({x:x+.5+sx*.14,y:y+.5+sy*.14,type:'papyrus',facing:roll});
      else if(roll%4===0) decor.push({x:x+.5-(sx?sx*.16:(roll%5-2)*.08),y:y+.5-(sy?sy*.16:(roll%3-1)*.12),type:'lotus',facing:roll});
    }));
    return {...spec,index,w,h,grid,water,decor,gates,objects,enemies,start,exit};
  }
  const CHAPTERS=CHAPTER_SPECS.map(buildChapter);
  const totalInteractives=CHAPTERS.reduce((n,c)=>n+c.objects.length,0);
  return Object.freeze({VERSION,DIFFICULTIES,THREATS,ARCHIVES,ACHIEVEMENTS,SLEEP,ENDINGS,CHAPTERS,totalInteractives});
});
