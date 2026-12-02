// Daily puzzles. Each day has 5 prompts. Each answer is [tier, "Display name", ...extra accepted spellings].
// Tiers: 0 Paperback (most common) .. 4 First Edition (rarest). Tiers are hand-set guesses at how
// well known each answer is, and can be retuned once real players' answers come in.
// people: true lets a unique first or last name count (e.g. "Clerval" for Henry Clerval).
// This file lives under api/_lib, so it is never served to browsers. Only the API reads it.
module.exports = [
// ---------- Day 1 ----------
[
 {q:"Name one of the five Bennet sisters", src:"Pride and Prejudice", people:true, a:[
  [0,"Elizabeth Bennet","lizzy","lizzie","eliza","elizabeth","liz","lizzy bennet","lizzie bennet","eliza bennet"],
  [1,"Jane Bennet","jane"],
  [2,"Lydia Bennet","lydia"],
  [3,"Mary Bennet","mary"],
  [4,"Kitty Bennet","kitty","catherine bennet","catherine"]]},
 {q:"Name a character in A Christmas Carol", src:"Charles Dickens", people:true, a:[
  [0,"Ebenezer Scrooge","scrooge"],[0,"Tiny Tim","tim cratchit","tim"],
  [1,"Bob Cratchit","bob"],[1,"Jacob Marley","marley"],
  [1,"Ghost of Christmas Past","christmas past"],[1,"Ghost of Christmas Present","christmas present"],
  [1,"Ghost of Christmas Yet to Come","christmas future","ghost of christmas future","christmas yet to come"],
  [2,"Fred","scrooges nephew","nephew fred"],[2,"Mr. Fezziwig","fezziwig","old fezziwig"],
  [2,"Mrs. Cratchit"],[3,"Mrs. Fezziwig"],[3,"Belle"],[3,"Fan","fan scrooge"],
  [3,"Martha Cratchit","martha"],[3,"Peter Cratchit","peter"],[3,"Belinda Cratchit","belinda"],
  [4,"Dick Wilkins"],[4,"Old Joe","joe"],[4,"Mrs. Dilber","dilber"],[4,"Topper"],[4,"Caroline"]]},
 {q:"Name a tragedy by Shakespeare", src:"William Shakespeare", a:[
  [0,"Romeo and Juliet","romeo & juliet"],[0,"Hamlet"],[0,"Macbeth"],
  [1,"Othello"],[1,"Julius Caesar"],[1,"King Lear","lear"],
  [2,"Antony and Cleopatra","antony & cleopatra"],
  [3,"Titus Andronicus"],[3,"Coriolanus"],
  [4,"Timon of Athens","timon"],[4,"Troilus and Cressida","troilus & cressida"]]},
 {q:"Name a character in The Great Gatsby", src:"F. Scott Fitzgerald", people:true, a:[
  [0,"Jay Gatsby","gatsby","james gatz","jimmy gatz"],[0,"Daisy Buchanan","daisy"],
  [1,"Nick Carraway","nick","carraway"],[1,"Tom Buchanan","tom"],
  [2,"Jordan Baker","jordan"],[2,"Myrtle Wilson","myrtle"],
  [3,"George Wilson"],[3,"Meyer Wolfsheim","wolfsheim","wolfshiem","meyer wolfshiem"],
  [4,"Owl Eyes","owl-eyes"],[4,"Klipspringer","ewing klipspringer"],[4,"Henry C. Gatz","henry gatz","mr gatz"],
  [4,"Dan Cody"],[4,"Michaelis"],[4,"Catherine","myrtles sister"],[4,"Pammy Buchanan","pammy"],
  [4,"Mr. McKee","chester mckee"],[4,"Mrs. McKee"],[4,"Ella Kaye"]]},
 {q:"Name a character in Homer's Odyssey", src:"Homer", people:true, a:[
  [0,"Odysseus","ulysses"],
  [1,"Penelope"],[1,"Athena","athene","minerva","pallas athena"],[1,"Zeus"],[1,"Poseidon"],
  [2,"Telemachus"],[2,"Polyphemus","cyclops","the cyclops"],[2,"Circe"],[2,"Calypso"],[2,"The Sirens","sirens","siren"],
  [3,"Scylla"],[3,"Charybdis"],[3,"Argos","argus"],[3,"Hermes"],[3,"Tiresias","teiresias"],[3,"Laertes"],
  [3,"Menelaus"],[3,"Helen","helen of troy"],[3,"Achilles"],[3,"Agamemnon"],
  [4,"Nausicaa","nausikaa"],[4,"Eumaeus"],[4,"Eurycleia","euryclea"],[4,"Antinous"],[4,"Eurymachus"],
  [4,"Nestor"],[4,"Aeolus"],[4,"Alcinous"],[4,"Arete"],[4,"Mentor"],[4,"Elpenor"],[4,"Eurylochus"],
  [4,"Anticlea"],[4,"Proteus"],[4,"Ino","leucothea"],[4,"Demodocus"],[4,"Phemius"],[4,"Irus"],
  [4,"Philoetius"],[4,"Melanthius"],[4,"Melantho"],[4,"Amphinomus"],[4,"Peisistratus","pisistratus"],
  [4,"Medon"],[4,"Halitherses"],[4,"Ctesippus"],[4,"Ajax"],[4,"Heracles","hercules"],
  [4,"Hephaestus"],[4,"Aphrodite"],[4,"Ares"],[4,"Antiphates"]]}
],
// ---------- Day 2 ----------
[
 {q:"Name a novel by Jane Austen", src:"Jane Austen", a:[
  [0,"Pride and Prejudice","pride & prejudice"],
  [1,"Emma"],[1,"Sense and Sensibility","sense & sensibility"],
  [2,"Persuasion"],
  [3,"Mansfield Park"],[3,"Northanger Abbey"],
  [4,"Lady Susan"],[4,"Sanditon"],[4,"The Watsons"]]},
 {q:"Name a character in Macbeth", src:"William Shakespeare", people:true, a:[
  [0,"Macbeth"],[0,"Lady Macbeth"],
  [1,"Banquo"],[1,"The Witches","witches","three witches","weird sisters","the weird sisters","witch"],[1,"King Duncan","duncan"],
  [2,"Macduff"],[2,"Malcolm"],
  [3,"Fleance"],[3,"Lady Macduff"],[3,"Donalbain"],
  [4,"Hecate"],[4,"Ross"],[4,"Lennox"],[4,"Seyton"],[4,"Siward"],[4,"Young Siward"],[4,"The Porter","porter"],
  [4,"Angus"],[4,"Menteith"],[4,"Caithness"]]},
 {q:"Name a character in Of Mice and Men", src:"John Steinbeck", people:true, a:[
  [0,"Lennie Small","lennie","lenny"],[0,"George Milton","george"],
  [1,"Curley"],[1,"Curley's Wife","curleys wife"],
  [2,"Candy"],[2,"Slim"],[2,"Crooks"],
  [3,"Carlson"],
  [4,"Whit"],[4,"The Boss","boss"],[4,"Aunt Clara"]]},
 {q:"Name an ancient Greek tragedy", src:"Aeschylus, Sophocles, Euripides", a:[
  [0,"Oedipus Rex","oedipus the king","oedipus tyrannus","oedipus"],[0,"Antigone"],
  [1,"Medea"],
  [2,"Agamemnon"],[2,"Electra"],
  [3,"The Bacchae","bacchae","bacchantes"],[3,"Prometheus Bound"],[3,"Oedipus at Colonus"],
  [3,"The Oresteia","oresteia"],[3,"The Trojan Women","trojan women"],
  [4,"The Libation Bearers","libation bearers","choephori"],[4,"The Eumenides","eumenides","the furies"],
  [4,"Hippolytus"],[4,"Ajax"],[4,"Philoctetes"],[4,"Women of Trachis","trachiniae"],[4,"The Persians","persians"],
  [4,"Seven Against Thebes"],[4,"The Suppliants","suppliants","suppliant women"],[4,"Alcestis"],[4,"Orestes"],
  [4,"Iphigenia in Aulis"],[4,"Iphigenia in Tauris","iphigenia among the taurians"],[4,"Hecuba"],[4,"Andromache"],
  [4,"Ion"],[4,"Helen"],[4,"Heracles","herakles","hercules furens"],[4,"The Phoenician Women","phoenician women","phoenissae"],
  [4,"Rhesus"],[4,"Children of Heracles","heracleidae"]]},
 {q:"Name a character in Romeo and Juliet", src:"William Shakespeare", people:true, a:[
  [0,"Romeo","romeo montague"],[0,"Juliet","juliet capulet"],
  [1,"Mercutio"],[1,"Tybalt"],
  [2,"The Nurse","nurse","juliets nurse"],[2,"Friar Laurence","friar lawrence"],[2,"Benvolio"],[2,"Lord Capulet","capulet"],
  [3,"Paris","count paris"],[3,"Lady Capulet"],[3,"Lord Montague","montague"],[3,"Prince Escalus","escalus","the prince"],[3,"Rosaline"],
  [4,"Lady Montague"],[4,"Balthasar"],[4,"Sampson"],[4,"Gregory"],[4,"Peter"],[4,"Abram"],[4,"Friar John"],
  [4,"The Apothecary","apothecary"]]}
],
// ---------- Day 3 ----------
[
 {q:"Name a novel by Charles Dickens", src:"Charles Dickens", a:[
  [0,"A Christmas Carol","christmas carol"],[0,"Great Expectations"],[0,"A Tale of Two Cities","tale of two cities"],[0,"Oliver Twist"],
  [1,"David Copperfield"],
  [2,"Bleak House"],[2,"Hard Times"],
  [3,"The Pickwick Papers","pickwick papers"],[3,"Nicholas Nickleby"],[3,"Little Dorrit"],[3,"Our Mutual Friend"],[3,"The Old Curiosity Shop","old curiosity shop"],
  [4,"Dombey and Son","dombey & son"],[4,"Martin Chuzzlewit"],[4,"Barnaby Rudge"],[4,"The Mystery of Edwin Drood","edwin drood"],
  [4,"The Chimes"],[4,"The Cricket on the Hearth"]]},
 {q:"Name a character in To Kill a Mockingbird", src:"Harper Lee", people:true, a:[
  [0,"Scout Finch","scout","jean louise finch","jean louise"],[0,"Atticus Finch","atticus"],
  [1,"Jem Finch","jem"],[1,"Boo Radley","boo","arthur radley"],[1,"Tom Robinson"],
  [2,"Dill","charles baker harris","dill harris"],[2,"Calpurnia","cal"],[2,"Bob Ewell"],
  [3,"Mayella Ewell","mayella"],[3,"Miss Maudie","maudie atkinson","miss maudie atkinson"],[3,"Heck Tate","sheriff tate"],
  [3,"Aunt Alexandra","alexandra"],[3,"Mrs. Dubose","dubose"],
  [4,"Judge Taylor"],[4,"Link Deas"],[4,"Walter Cunningham"],[4,"Dolphus Raymond"],[4,"Uncle Jack","jack finch"],
  [4,"Zeebo"],[4,"Reverend Sykes"],[4,"Nathan Radley"],[4,"Stephanie Crawford","miss stephanie"],[4,"Mr. Underwood","underwood"],
  [4,"Helen Robinson"],[4,"Burris Ewell"],[4,"Cecil Jacobs"],[4,"Miss Caroline","caroline fisher"],[4,"Francis Hancock","francis"],
  [4,"Lula"],[4,"Mr. Gilmer","gilmer"]]},
 {q:"Name a novel by one of the Brontë sisters", src:"Charlotte, Emily and Anne Brontë", a:[
  [0,"Jane Eyre"],[0,"Wuthering Heights"],
  [3,"Agnes Grey"],[3,"The Tenant of Wildfell Hall","tenant of wildfell hall"],[3,"Villette"],
  [4,"Shirley"],[4,"The Professor"]]},
 {q:"Name a character in Hamlet", src:"William Shakespeare", people:true, a:[
  [0,"Hamlet","prince hamlet"],
  [1,"Ophelia"],[1,"Claudius","king claudius"],[1,"Gertrude","queen gertrude"],[1,"Polonius"],
  [2,"Horatio"],[2,"Laertes"],[2,"The Ghost","ghost","hamlets father","ghost of hamlets father","king hamlet"],
  [3,"Rosencrantz"],[3,"Guildenstern"],[3,"Yorick"],[3,"Fortinbras"],
  [4,"Osric"],[4,"Marcellus"],[4,"Bernardo","barnardo"],[4,"Francisco"],[4,"Reynaldo"],[4,"Voltemand","voltimand"],
  [4,"Cornelius"],[4,"The Gravedigger","gravedigger","gravediggers"]]},
 {q:"Name one of the nine circles of Hell in Dante's Inferno", src:"Dante Alighieri", a:[
  [1,"Limbo"],[1,"Treachery","traitors"],
  [2,"Lust","lustful"],[2,"Gluttony","gluttons"],[2,"Wrath","anger"],
  [3,"Greed","avarice","greedy"],[3,"Violence","violent"],[3,"Fraud","fraudulent"],
  [4,"Heresy","heretics"]]}
],
// ---------- Day 4 ----------
[
 {q:"Name an animal in Animal Farm", src:"George Orwell", people:true, a:[
  [0,"Napoleon"],[0,"Snowball"],
  [1,"Boxer"],[1,"Squealer"],[1,"Old Major","major"],
  [2,"Benjamin"],[2,"Clover"],
  [3,"Moses"],[3,"Mollie"],
  [4,"Muriel"],[4,"Minimus"],[4,"Bluebell"],[4,"Jessie"],[4,"Pincher"],[4,"Pinkeye"]]},
 {q:"Name a comedy or romance by Shakespeare", src:"William Shakespeare", a:[
  [0,"A Midsummer Night's Dream","midsummer nights dream","a midsummer nights dream"],
  [1,"Much Ado About Nothing"],[1,"Twelfth Night"],[1,"The Taming of the Shrew","taming of the shrew"],
  [2,"The Merchant of Venice","merchant of venice"],[2,"As You Like It"],[2,"The Tempest","tempest"],
  [3,"The Comedy of Errors","comedy of errors"],[3,"The Merry Wives of Windsor","merry wives of windsor"],[3,"The Winter's Tale","winters tale"],
  [3,"All's Well That Ends Well","alls well that ends well"],[3,"Measure for Measure"],[3,"Love's Labour's Lost","loves labours lost","loves labors lost"],
  [4,"The Two Gentlemen of Verona","two gentlemen of verona"],[4,"Cymbeline"],[4,"Pericles","pericles prince of tyre"],
  [4,"The Two Noble Kinsmen","two noble kinsmen"],[4,"Troilus and Cressida","troilus & cressida"]]},
 {q:"Name a character in Frankenstein", src:"Mary Shelley", people:true, a:[
  [0,"Victor Frankenstein","victor","frankenstein"],[0,"The Creature","creature","monster","the monster","frankensteins monster","the daemon","daemon"],
  [2,"Elizabeth Lavenza","elizabeth"],
  [3,"Henry Clerval"],[3,"Robert Walton"],[3,"William Frankenstein","william"],[3,"Justine Moritz","justine"],
  [4,"Alphonse Frankenstein","alphonse"],[4,"Ernest Frankenstein","ernest"],[4,"Caroline Beaufort","caroline"],
  [4,"De Lacey","old de lacey"],[4,"Felix De Lacey","felix"],[4,"Agatha De Lacey","agatha"],[4,"Safie"],
  [4,"M. Krempe","krempe"],[4,"M. Waldman","waldman"],[4,"Mr. Kirwin","kirwin"],[4,"Margaret Saville"]]},
 {q:"Name a book by Mark Twain", src:"Mark Twain", a:[
  [0,"Adventures of Huckleberry Finn","huckleberry finn","huck finn","the adventures of huckleberry finn"],
  [0,"The Adventures of Tom Sawyer","tom sawyer","adventures of tom sawyer"],
  [2,"The Prince and the Pauper","prince and the pauper"],[2,"A Connecticut Yankee in King Arthur's Court","connecticut yankee","a connecticut yankee"],
  [3,"Pudd'nhead Wilson","puddnhead wilson","the tragedy of puddnhead wilson"],[3,"Life on the Mississippi"],[3,"The Innocents Abroad","innocents abroad"],[3,"Roughing It"],
  [4,"The Gilded Age","gilded age"],[4,"Personal Recollections of Joan of Arc","joan of arc"],[4,"Tom Sawyer Abroad"],
  [4,"Tom Sawyer, Detective","tom sawyer detective"],[4,"The Mysterious Stranger","mysterious stranger"],[4,"Following the Equator"],
  [4,"A Tramp Abroad","tramp abroad"],[4,"The American Claimant"],[4,"The Celebrated Jumping Frog of Calaveras County","the celebrated jumping frog","jumping frog"]]},
 {q:"Name a member of the Pequod's crew in Moby-Dick", src:"Herman Melville", people:true, a:[
  [0,"Captain Ahab","ahab"],
  [1,"Ishmael"],[1,"Queequeg"],[1,"Starbuck"],
  [3,"Stubb"],[3,"Flask"],[3,"Tashtego"],[3,"Daggoo"],
  [4,"Fedallah"],[4,"Pip"],[4,"Fleece"],[4,"Perth"],[4,"Bulkington"],[4,"Dough-Boy","doughboy"]]}
],
// ---------- Day 5 ----------
[
 {q:"Name a character in Lord of the Flies", src:"William Golding", people:true, a:[
  [0,"Ralph"],[0,"Piggy"],[0,"Jack Merridew","jack"],
  [1,"Simon"],[1,"Roger"],
  [2,"Sam and Eric","samneric","sam","eric","sam n eric"],
  [3,"Maurice"],[3,"Robert"],
  [4,"Percival","percival wemys madison"],[4,"Johnny"],[4,"Henry"],[4,"Bill"],[4,"The Naval Officer","naval officer","officer"],[4,"Phil"]]},
 {q:"Name a character in Jane Eyre", src:"Charlotte Brontë", people:true, a:[
  [0,"Jane Eyre","jane"],[0,"Edward Rochester","rochester","mr rochester"],
  [1,"Bertha Mason","bertha"],
  [2,"Adèle Varens","adele"],[2,"St. John Rivers","st john","st john rivers"],[2,"Helen Burns"],[2,"Mrs. Reed","aunt reed","sarah reed"],
  [3,"Mr. Brocklehurst","brocklehurst"],[3,"Mrs. Fairfax","fairfax"],[3,"Blanche Ingram","blanche"],[3,"Grace Poole"],[3,"Miss Temple","maria temple"],[3,"John Reed"],
  [4,"Diana Rivers","diana"],[4,"Mary Rivers"],[4,"Eliza Reed"],[4,"Georgiana Reed","georgiana"],[4,"Bessie Lee","bessie"],
  [4,"Richard Mason"],[4,"Rosamond Oliver","rosamond"],[4,"Céline Varens","celine"],[4,"Miss Scatcherd","scatcherd"],
  [4,"Pilot"],[4,"Leah"],[4,"John Eyre"]]},
 {q:"Name an epic poem from ancient Greece or Rome", src:"Homer, Virgil, Ovid and others", a:[
  [0,"The Odyssey","odyssey"],[0,"The Iliad","iliad"],
  [1,"The Aeneid","aeneid"],
  [2,"Metamorphoses","the metamorphoses"],
  [3,"Theogony"],[3,"Argonautica","the argonautica"],
  [4,"Works and Days"],[4,"Pharsalia","bellum civile","de bello civili"],[4,"Thebaid","the thebaid"],[4,"Punica"],
  [4,"Achilleid"],[4,"Posthomerica","the fall of troy"],[4,"De Rerum Natura","on the nature of things"]]},
 {q:"Name a character in The Scarlet Letter", src:"Nathaniel Hawthorne", people:true, a:[
  [0,"Hester Prynne","hester"],
  [1,"Pearl"],[1,"Arthur Dimmesdale","dimmesdale","reverend dimmesdale"],[1,"Roger Chillingworth","chillingworth"],
  [3,"Governor Bellingham","bellingham"],[3,"Mistress Hibbins","hibbins","mrs hibbins"],
  [4,"John Wilson","reverend wilson","mr wilson"],[4,"The Beadle","beadle"],[4,"Master Brackett","brackett"]]},
 {q:"Name a novel or novella by Leo Tolstoy", src:"Leo Tolstoy", a:[
  [0,"War and Peace","war & peace"],[0,"Anna Karenina"],
  [2,"The Death of Ivan Ilyich","death of ivan ilyich","the death of ivan ilych"],
  [3,"Resurrection"],[3,"The Kreutzer Sonata","kreutzer sonata"],[3,"Hadji Murad","hadji murat"],
  [4,"Childhood"],[4,"Boyhood"],[4,"Youth"],[4,"The Cossacks","cossacks"],[4,"Family Happiness"],[4,"Master and Man"],[4,"Father Sergius"]]}
],
// ---------- Day 6 ----------
[
 {q:"Name a character in Little Women", src:"Louisa May Alcott", people:true, a:[
  [0,"Jo March","jo","josephine march"],
  [1,"Amy March","amy"],[1,"Beth March","beth","elizabeth march"],[1,"Meg March","meg","margaret march"],[1,"Laurie","theodore laurence","teddy"],
  [2,"Marmee","mrs march"],[2,"Aunt March"],
  [3,"Mr. March","father march"],[3,"Professor Bhaer","friedrich bhaer","fritz bhaer","bhaer"],[3,"John Brooke","brooke","mr brooke"],[3,"Mr. Laurence","james laurence"],
  [4,"Hannah Mullet","hannah"],[4,"Sallie Gardiner","sallie moffat"],[4,"Annie Moffat"],[4,"Daisy Brooke","daisy"],[4,"Demi Brooke","demi"],
  [4,"Fred Vaughn"],[4,"Kate Vaughn"],[4,"Aunt Carrol"]]},
 {q:"Name a character in Julius Caesar", src:"William Shakespeare", people:true, a:[
  [0,"Julius Caesar","caesar"],[0,"Brutus","marcus brutus"],
  [1,"Mark Antony","antony","marc antony"],[1,"Cassius"],
  [2,"Calpurnia","calphurnia"],
  [3,"Portia"],[3,"Octavius","octavius caesar"],[3,"Casca"],[3,"The Soothsayer","soothsayer"],
  [4,"Cicero"],[4,"Cinna"],[4,"Cinna the Poet"],[4,"Decius Brutus","decius"],[4,"Lepidus"],[4,"Trebonius"],[4,"Ligarius"],
  [4,"Metellus Cimber","metellus"],[4,"Flavius"],[4,"Marullus","murellus"],[4,"Lucius"],[4,"Artemidorus"],[4,"Titinius"],
  [4,"Messala"],[4,"Pindarus"],[4,"Strato"],[4,"Lucilius"]]},
 {q:"Name a character in Dracula", src:"Bram Stoker", people:true, a:[
  [0,"Count Dracula","dracula"],
  [1,"Abraham Van Helsing","van helsing"],[1,"Jonathan Harker","jonathan"],[1,"Mina Harker","mina","mina murray"],
  [2,"Lucy Westenra","lucy"],[2,"Renfield","r m renfield"],
  [3,"Dr. Seward","john seward","seward"],[3,"Arthur Holmwood","holmwood","lord godalming"],[3,"Quincey Morris","quincey"],
  [4,"The Brides of Dracula","brides of dracula","the three sisters","the brides","dracula's brides"],[4,"Mr. Swales","swales"],
  [4,"Mrs. Westenra"],[4,"Mr. Hawkins","peter hawkins"],[4,"Sister Agatha"]]},
 {q:"Name a novel or novella by Fyodor Dostoevsky", src:"Fyodor Dostoevsky", a:[
  [0,"Crime and Punishment","crime & punishment"],
  [1,"The Brothers Karamazov","brothers karamazov"],
  [2,"Notes from Underground","notes from the underground"],[2,"The Idiot","idiot"],
  [3,"Demons","the possessed","devils","the devils"],[3,"White Nights"],[3,"The Gambler","gambler"],
  [4,"Poor Folk"],[4,"The Double","double"],[4,"The Adolescent","a raw youth","the raw youth"],[4,"Humiliated and Insulted","the insulted and humiliated","the insulted and injured"],
  [4,"The House of the Dead","house of the dead","notes from a dead house"],[4,"Netochka Nezvanova"],[4,"The Eternal Husband"],
  [4,"Uncle's Dream"],[4,"The Village of Stepanchikovo"]]},
 {q:"Name a character in Homer's Iliad", src:"Homer", people:true, a:[
  [0,"Achilles"],
  [1,"Hector"],[1,"Helen","helen of troy"],[1,"Paris"],[1,"Agamemnon"],[1,"Zeus"],
  [2,"Patroclus"],[2,"Priam"],[2,"Odysseus","ulysses"],[2,"Menelaus"],[2,"Athena","athene"],[2,"Apollo"],[2,"Hera"],[2,"Aphrodite"],
  [3,"Ajax","great ajax","ajax the great","telamonian ajax"],[3,"Andromache"],[3,"Diomedes"],[3,"Nestor"],[3,"Hecuba"],[3,"Briseis"],
  [3,"Thetis"],[3,"Ares"],[3,"Poseidon"],[3,"Hephaestus"],[3,"Hermes"],[3,"Aeneas"],
  [4,"Iris"],[4,"Cassandra"],[4,"Sarpedon"],[4,"Glaucus"],[4,"Chryseis"],[4,"Chryses"],[4,"Calchas"],[4,"Phoenix"],
  [4,"Antilochus"],[4,"Teucer"],[4,"Idomeneus"],[4,"Pandarus"],[4,"Dolon"],[4,"Polydamas"],[4,"Astyanax"],
  [4,"Thersites"],[4,"Euphorbus"],[4,"Automedon"],[4,"Lycaon"],[4,"Deiphobus"],[4,"Helenus"],[4,"Antenor"],[4,"Rhesus"],
  [4,"Little Ajax","ajax the lesser","locrian ajax","lesser ajax"]]}
],
// ---------- Day 7 ----------
[
 {q:"Name a character in Pride and Prejudice who isn't a Bennet", src:"Jane Austen", people:true, a:[
  [0,"Mr. Darcy","darcy","fitzwilliam darcy"],
  [1,"Mr. Bingley","bingley","charles bingley"],[1,"Mr. Wickham","wickham","george wickham"],[1,"Mr. Collins","collins","william collins"],
  [2,"Lady Catherine de Bourgh","lady catherine","catherine de bourgh"],[2,"Charlotte Lucas","charlotte","charlotte collins"],
  [3,"Caroline Bingley","caroline","miss bingley"],[3,"Georgiana Darcy","georgiana"],[3,"Mr. Gardiner"],[3,"Mrs. Gardiner"],[3,"Colonel Fitzwilliam"],
  [4,"Anne de Bourgh"],[4,"Sir William Lucas"],[4,"Maria Lucas"],[4,"Lady Lucas"],[4,"Mrs. Phillips","aunt phillips"],[4,"Mr. Hurst","hurst"],
  [4,"Louisa Hurst","mrs hurst","louisa"],[4,"Colonel Forster"],[4,"Mrs. Forster","harriet forster"],[4,"Mrs. Reynolds","reynolds"],
  [4,"Mr. Denny","denny"],[4,"Mrs. Younge","younge"],[4,"Mrs. Jenkinson","jenkinson"]]},
 {q:"Name a character in Alice's Adventures in Wonderland", src:"Lewis Carroll", people:true, a:[
  [0,"Alice"],[0,"The White Rabbit","white rabbit"],[0,"The Cheshire Cat","cheshire cat"],[0,"The Mad Hatter","mad hatter","hatter","the hatter"],[0,"The Queen of Hearts","queen of hearts"],
  [1,"The March Hare","march hare"],[1,"The Caterpillar","caterpillar"],
  [2,"The Dormouse","dormouse"],[2,"The King of Hearts","king of hearts"],[2,"The Duchess","duchess"],
  [3,"The Mock Turtle","mock turtle"],[3,"The Gryphon","gryphon","griffin"],[3,"The Knave of Hearts","knave of hearts"],[3,"The Dodo","dodo"],
  [4,"Bill the Lizard","bill"],[4,"The Cook","cook"],[4,"The Mouse","mouse"],[4,"The Lory","lory"],[4,"The Eaglet","eaglet"],[4,"The Duck","duck"],
  [4,"The Pigeon","pigeon"],[4,"The Frog-Footman","frog footman"],[4,"The Fish-Footman","fish footman"],[4,"Dinah"],[4,"Pat"],
  [4,"Alice's Sister","alices sister"],[4,"The Gardeners","five","seven","two","the playing card gardeners"]]},
 {q:"Name a character in Othello", src:"William Shakespeare", people:true, a:[
  [0,"Othello"],[0,"Iago"],
  [1,"Desdemona"],
  [2,"Michael Cassio","cassio"],[2,"Emilia"],
  [3,"Roderigo"],[3,"Brabantio"],
  [4,"Bianca"],[4,"Lodovico"],[4,"Gratiano"],[4,"Montano"],[4,"The Duke of Venice","duke of venice"],[4,"The Clown","clown"]]},
 {q:"Name a character in Wuthering Heights", src:"Emily Brontë", people:true, a:[
  [0,"Heathcliff"],[0,"Catherine Earnshaw","cathy","catherine","cathy earnshaw"],
  [1,"Edgar Linton","edgar"],
  [2,"Nelly Dean","nelly","ellen dean"],[2,"Mr. Lockwood","lockwood"],[2,"Isabella Linton","isabella"],
  [3,"Hindley Earnshaw","hindley"],[3,"Hareton Earnshaw","hareton"],[3,"Catherine Linton","young cathy","cathy linton","catherine heathcliff"],[3,"Joseph"],
  [4,"Linton Heathcliff","linton"],[4,"Frances Earnshaw","frances"],[4,"Zillah"],[4,"Mr. Earnshaw"],[4,"Mr. Kenneth","kenneth"],[4,"Mr. Green"]]},
 {q:"Name one of the twelve Olympian gods", src:"Greek mythology", a:[
  [0,"Zeus","jupiter","jove"],
  [1,"Athena","athene","minerva"],[1,"Poseidon","neptune"],[1,"Hera","juno"],[1,"Apollo"],[1,"Aphrodite","venus"],
  [2,"Ares","mars"],[2,"Hermes","mercury"],[2,"Artemis","diana"],
  [3,"Hephaestus","vulcan","hephaistos"],[3,"Demeter","ceres"],[3,"Dionysus","bacchus","dionysos"],
  [4,"Hestia","vesta"],[4,"Hades","pluto"]]}
]
];
