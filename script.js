
// Supabase Auth + 週間得点ランキング（正解1問につき1点）
// Publishable Keyはブラウザ用です。Secret / service_role keyは絶対に記載しないでください。
const SUPABASE_URL = 'https://icmzxmqrudsgqwyweoij.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_irFnf7zdqozmssJq_6xhxg_BD0dk9d6';
let rankingClient = null;
let rankingPlayerRegistered = false;
let rankingRequestInProgress = false;

function setAccountStatus(message) {
  const el = document.getElementById('account-status');
  if (el) el.textContent = message;
}
function setAccountButtons({ registered = false, busy = false } = {}) {
  const register = document.getElementById('register-player');
  const login = document.getElementById('login-player');
  const logout = document.getElementById('logout-player');
  const resend = document.getElementById('resend-confirmation');
  if (register) register.disabled = busy || registered;
  if (login) login.disabled = busy || registered;
  if (logout) logout.disabled = busy || !registered;
  if (resend) resend.disabled = busy || registered;
}
function getAccountInputs() {
  const name = document.getElementById('account-name').value.trim();
  const email = document.getElementById('account-email').value.trim();
  const password = document.getElementById('account-password').value;
  if (!name || name.length > 30) throw new Error('ニックネームを1〜30文字で入力してください。');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('有効なメールアドレスを入力してください。');
  if (password.length < 6) throw new Error('パスワードは6文字以上で入力してください。');
  return { name, email, password };
}
function getRankingClient() {
  if (rankingClient) return rankingClient;
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error('Supabaseライブラリを読み込めませんでした。');
  }
  rankingClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
  );
  return rankingClient;
}
async function registerRankingPlayer() {
  if (rankingRequestInProgress) return;
  rankingRequestInProgress = true;
  setAccountButtons({ busy: true });
  try {
    const { name, email, password } = getAccountInputs();
    const client = getRankingClient();
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { nickname: name },
        emailRedirectTo: window.location.origin
      }
    });
    if (error) throw error;
    if (data.user && data.session) {
      rankingPlayerRegistered = true;
      setAccountStatus('登録しました。ログインしています。');
      setAccountButtons({ registered: true });
      await saveRankingPlayer(name);
    } else {
      setAccountStatus('確認メールを送信しました。メール内のリンクを開いてください。');
      setAccountButtons({ registered: false });
    }
  } catch (error) {
    setAccountStatus('登録できませんでした：' + error.message);
  } finally {
    rankingRequestInProgress = false;
    setAccountButtons({ registered: rankingPlayerRegistered });
  }
}
async function loginRankingPlayer() {
  if (rankingRequestInProgress) return;
  rankingRequestInProgress = true;
  setAccountButtons({ busy: true });
  try {
    const { email, password } = getAccountInputs();
    const client = getRankingClient();
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password
    });
    if (error) throw error;
    rankingPlayerRegistered = true;
    setAccountStatus('ログインしました。');
    setAccountButtons({ registered: true });
    const name = data.user.user_metadata?.nickname || 'プレイヤー';
    await saveRankingPlayer(name);
    await loadRanking();
  } catch (error) {
    setAccountStatus('ログインできませんでした：' + error.message);
  } finally {
    rankingRequestInProgress = false;
    setAccountButtons({ registered: rankingPlayerRegistered });
  }
}
async function resendSignupConfirmation() {
  if (rankingRequestInProgress) return;
  rankingRequestInProgress = true;
  setAccountButtons({ busy: true });
  try {
    const email = document.getElementById('account-email').value.trim();
    if (!email) throw new Error('メールアドレスを入力してください。');
    const client = getRankingClient();
    const { error } = await client.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: window.location.origin }
    });
    if (error) throw error;
    setAccountStatus('確認メールを再送信しました。メールをご確認ください。');
  } catch (error) {
    setAccountStatus('再送信できませんでした：' + error.message);
  } finally {
    rankingRequestInProgress = false;
    setAccountButtons({ registered: rankingPlayerRegistered });
  }
}
async function logoutRankingPlayer() {
  try {
    const client = getRankingClient();
    const { error } = await client.auth.signOut();
    if (error) throw error;
    rankingPlayerRegistered = false;
    setAccountStatus('ログアウトしました。');
    setAccountButtons({ registered: false });
  } catch (error) {
    setAccountStatus('ログアウトできませんでした：' + error.message);
  }
}
async function saveRankingPlayer(name) {
  try {
    const client = getRankingClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user) return;
    const { error } = await client
      .from('players')
      .upsert({
        id: user.id,
        nickname: name
      }, { onConflict: 'id' });
    if (error) throw error;
  } catch (error) {
    console.error('プレイヤー情報の保存に失敗しました:', error);
  }
}
async function submitRankingScore(score) {
  try {
    const client = getRankingClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user) return;
    const { error } = await client
      .from('scores')
      .insert({
        user_id: user.id,
        score: score
      });
    if (error) throw error;
  } catch (error) {
    console.error('スコアの送信に失敗しました:', error);
  }
}
async function loadRanking() {
  const list = document.getElementById('ranking-list');
  if (!list) return;
  try {
    const client = getRankingClient();
    const { data, error } = await client.rpc('get_weekly_ranking');
    if (error) throw error;
    list.innerHTML = '';
    if (!data || data.length === 0) {
      list.innerHTML = '<p>まだランキングデータがありません。</p>';
      return;
    }
    data.forEach((player, index) => {
      const item = document.createElement('div');
      item.className = 'ranking-item';
      item.innerHTML = `
        <span class="ranking-rank">${index + 1}位</span>
        <span class="ranking-name"></span>
        <span class="ranking-score">${player.total_score}点</span>
      `;
      item.querySelector('.ranking-name').textContent = player.nickname;
      list.appendChild(item);
    });
  } catch (error) {
    console.error('ランキング取得エラー:', error);
    list.innerHTML = '<p>ランキングを取得できませんでした。</p>';
  }
}
async function initRanking() {
  try {
    const client = getRankingClient();
    const { data: { session } } = await client.auth.getSession();
    if (session) {
      rankingPlayerRegistered = true;
      setAccountStatus('ログインしています。');
      setAccountButtons({ registered: true });
    } else {
      rankingPlayerRegistered = false;
      setAccountButtons({ registered: false });
    }
    client.auth.onAuthStateChange((_event, session) => {
      rankingPlayerRegistered = !!session;
      setAccountButtons({ registered: rankingPlayerRegistered });
    });
    await loadRanking();
  } catch (error) {
    console.error('Supabase初期化エラー:', error);
    setAccountStatus('接続できませんでした：' + error.message);
  }
}

// 百人一首データ
const POEMS = [
  { n: 1, kami: 'あきのたの かりほのいほの とまをあらみ', shimo: 'わがころもでは つゆにぬれつつ', author: '天智天皇', color: '桃' },
  { n: 2, kami: 'はるすぎて なつきにけらし しろたへの', shimo: 'ころもほすてふ あまのかぐやま', author: '持統天皇', color: '黄' },
  { n: 3, kami: 'あしびきの やまどりのをの しだりをの', shimo: 'ながながしよを ひとりかもねむ', author: '柿本人麻呂', color: '青' },
  { n: 4, kami: 'たごのうらに うちいでてみれば しろたへの', shimo: 'ふじのたかねに ゆきはふりつつ', author: '山部赤人', color: '緑' },
  { n: 5, kami: 'おくやまに もみぢふみわけ なくしかの', shimo: 'こゑきくときぞ あきはかなしき', author: '猿丸大夫', color: '橙' },
  { n: 6, kami: 'かささぎの わたせるはしに おくしもの', shimo: 'しろきをみれば よぞふけにける', author: '中納言家持', color: '桃' },
  { n: 7, kami: 'あまのはら ふりさけみれば かすがなる', shimo: 'みかさのやまに いでしつきかも', author: '安倍仲麻呂', color: '黄' },
  { n: 8, kami: 'わがいほは みやこのたつみ しかぞすむ', shimo: 'よをうぢやまと ひとはいふなり', author: '喜撰法師', color: '青' },
  { n: 9, kami: 'はなのいろは うつりにけりな いたづらに', shimo: 'わがみよにふる ながめせしまに', author: '小野小町', color: '緑' },
  { n: 10, kami: 'これやこの ゆくもかへるも わかれては', shimo: 'しるもしらぬも あふさかのせき', author: '蝉丸', color: '橙' },
  { n: 11, kami: 'わたのはら やそしまかけて こぎいでぬと', shimo: 'ひとにはつげよ あまのつりぶね', author: '参議篁', color: '桃' },
  { n: 12, kami: 'あまつかぜ くものかよひぢ ふきとぢよ', shimo: 'をとめのすがた しばしとどめむ', author: '僧正遍昭', color: '黄' },
  { n: 13, kami: 'つくばねの みねよりおつる みなのがは', shimo: 'こひぞつもりて ふちとなりぬる', author: '陽成院', color: '青' },
  { n: 14, kami: 'みちのくの しのぶもぢずり たれゆゑに', shimo: 'みだれそめにし われならなくに', author: '河原左大臣', color: '緑' },
  { n: 15, kami: 'きみがため はるののにいでて わかなつむ', shimo: 'わがころもでに ゆきはふりつつ', author: '光孝天皇', color: '橙' },
  { n: 16, kami: 'たちわかれ いなばのやまの みねにおふる', shimo: 'まつとしきかば いまかへりこむ', author: '中納言行平', color: '桃' },
  { n: 17, kami: 'ちはやぶる かみよもきかず たつたがは', shimo: 'からくれなゐに みづくくるとは', author: '在原業平朝臣', color: '黄' },
  { n: 18, kami: 'すみのえの きしによるなみ よるさへや', shimo: 'ゆめのかよひぢ ひとめよくらむ', author: '藤原敏行朝臣', color: '青' },
  { n: 19, kami: 'なにわがた みじかきあしの ふしのまも', shimo: 'あはでこのよを すぐしてよとや', author: '伊勢', color: '緑' },
  { n: 20, kami: 'わびぬれば いまはたおなじ なにわなる', shimo: 'みをつくしても あはむとぞおもふ', author: '元良親王', color: '橙' },
  { n: 21, kami: 'いまこむと いひしばかりに ながつきの', shimo: 'ありあけのつきを まちいでつるかな', author: '素性法師', color: '桃' },
  { n: 22, kami: 'ふくからに あきのくさきの しをるれば', shimo: 'むべやまかぜを あらしといふらむ', author: '文屋康秀', color: '黄' },
  { n: 23, kami: 'つきみれば ちぢにものこそ かなしけれ', shimo: 'わがみひとつの あきにはあらねど', author: '大江千里', color: '青' },
  { n: 24, kami: 'このたびは ぬさもとりあへず たむけやま', shimo: 'もみぢのにしき かみのまにまに', author: '菅家', color: '緑' },
  { n: 25, kami: 'なにしおはば あふさかやまの さねかづら', shimo: 'ひとにしられで くるよしもがな', author: '三条右大臣', color: '橙' },
  { n: 26, kami: 'おぐらやま みねのもみぢば こころあらば', shimo: 'いまひとたびの みゆきまたなむ', author: '貞信公', color: '桃' },
  { n: 27, kami: 'みかのはら わきてながるる いづみがは', shimo: 'いつみきとてか こひしかるらむ', author: '中納言兼輔', color: '黄' },
  { n: 28, kami: 'やまざとは ふゆぞさびしさ まさりける', shimo: 'ひとめもくさも かれぬとおもへば', author: '源宗于朝臣', color: '青' },
  { n: 29, kami: 'こころあてに おらばやおらむ はつしもの', shimo: 'おきまどはせる しらぎくのはな', author: '凡河内躬恒', color: '緑' },
  { n: 30, kami: 'ありあけの つれなくみえし わかれより', shimo: 'あかつきばかり うきものはなし', author: '壬生忠岑', color: '橙' },
  { n: 31, kami: 'あさぼらけ ありあけのつきと みるまでに', shimo: 'よしののさとに ふれるしらゆき', author: '坂上是則', color: '桃' },
  { n: 32, kami: 'やまがはに かぜのかけたる しがらみは', shimo: 'ながれもあへぬ もみぢなりけり', author: '春道列樹', color: '黄' },
  { n: 33, kami: 'ひさかたの ひかりのどけき はるのひに', shimo: 'しづこころなく はなのちるらむ', author: '紀友則', color: '青' },
  { n: 34, kami: 'たれをかも しるひとにせむ たかさごの', shimo: 'まつもむかしの ともならなくに', author: '藤原興風', color: '緑' },
  { n: 35, kami: 'ひとはいさ こころもしらず ふるさとは', shimo: 'はなぞむかしの かににほひける', author: '紀貫之', color: '橙' },
  { n: 36, kami: 'なつのよは まだよひながら あけぬるを', shimo: 'くものいづこに つきやどるらむ', author: '清原深養父', color: '桃' },
  { n: 37, kami: 'しらつゆに かぜのふきしく あきののは', shimo: 'つらぬきとめぬ たまぞちりける', author: '文屋朝康', color: '黄' },
  { n: 38, kami: 'わすらるる みをばおもはず ちかひてし', shimo: 'ひとのいのちの をしくもあるかな', author: '右近', color: '青' },
  { n: 39, kami: 'あさぢうの おののしのはら しのぶれど', shimo: 'あまりてなどか ひとのこひしき', author: '参議等', color: '緑' },
  { n: 40, kami: 'しのぶれど いろにいでにけり わがこひは', shimo: 'ものやおもふと ひとのとふまで', author: '平兼盛', color: '橙' },
  { n: 41, kami: 'こひすてふ わがなはまだき たちにけり', shimo: 'ひとしれずこそ おもひそめしか', author: '壬生忠見', color: '桃' },
  { n: 42, kami: 'ちぎりきな かたみにそでを しぼりつつ', shimo: 'すゑのまつやま なみこさじとは', author: '清原元輔', color: '黄' },
  { n: 43, kami: 'あひみての のちのこころに くらぶれば', shimo: 'むかしはものを おもはざりけり', author: '権中納言敦忠', color: '青' },
  { n: 44, kami: 'あふことの たえてしなくは なかなかに', shimo: 'ひとをもみをも うらみざらまし', author: '中納言朝忠', color: '緑' },
  { n: 45, kami: 'あはれとも いふべきひとは おもほえで', shimo: 'みのいたづらに なりぬべきかな', author: '謙徳公', color: '橙' },
  { n: 46, kami: 'ゆらのとを わたるふなびと かぢをたえ', shimo: 'ゆくへもしらぬ こひのみちかな', author: '曽禰好忠', color: '桃' },
  { n: 47, kami: 'やへむぐら しげれるやどの さびしきに', shimo: 'ひとこそみえね あきはきにけり', author: '恵慶法師', color: '黄' },
  { n: 48, kami: 'かぜをいたみ いはうつなみの おのれのみ', shimo: 'くだけてものを おもふころかな', author: '源重之', color: '青' },
  { n: 49, kami: 'みかきもり ゑじのたくひの よるはもえ', shimo: 'ひるはきえつつ ものをこそおもへ', author: '大中臣能宣朝臣', color: '緑' },
  { n: 50, kami: 'きみがため をしからざりし いのちさへ', shimo: 'ながくもがなと おもひけるかな', author: '藤原義孝', color: '橙' },
  { n: 51, kami: 'かくとだに えやはいぶきの さしもぐさ', shimo: 'さしもしらじな もゆるおもひを', author: '藤原実方朝臣', color: '桃' },
  { n: 52, kami: 'あけぬれば くるるものとは しりながら', shimo: 'なほうらめしき あさぼらけかな', author: '藤原道信朝臣', color: '黄' },
  { n: 53, kami: 'なげきつつ ひとりぬるよの あくるまは', shimo: 'いかにひさしき ものとかはしる', author: '右大将道綱母', color: '青' },
  { n: 54, kami: 'わすれじの ゆくすゑまでは かたければ', shimo: 'けふをかぎりの いのちともがな', author: '儀同三司母', color: '緑' },
  { n: 55, kami: 'たきのおとは たえてひさしく なりぬれど', shimo: 'なこそながれて なほきこえけれ', author: '大納言公任', color: '橙' },
  { n: 56, kami: 'あらざらむ このよのほかの おもひでに', shimo: 'いまひとたびの あふこともがな', author: '和泉式部', color: '桃' },
  { n: 57, kami: 'めぐりあひて みしやそれとも わかぬまに', shimo: 'くもがくれにし よはのつきかな', author: '紫式部', color: '黄' },
  { n: 58, kami: 'ありまやま ゐなのささはら かぜふけば', shimo: 'いでそよひとを わすれやはする', author: '大弐三位', color: '青' },
  { n: 59, kami: 'やすらはで ねなましものを さよふけて', shimo: 'かたぶくまでの つきをみしかな', author: '赤染衛門', color: '緑' },
  { n: 60, kami: 'おほえやま いくののみちの とほければ', shimo: 'まだふみもみず あまのはしだて', author: '小式部内侍', color: '橙' },
  { n: 61, kami: 'いにしへの ならのみやこの やへざくら', shimo: 'けふここのへに にほひぬるかな', author: '伊勢大輔', color: '桃' },
  { n: 62, kami: 'よをこめて とりのそらねは はかるとも', shimo: 'よにあふさかの せきはゆるさじ', author: '清少納言', color: '黄' },
  { n: 63, kami: 'いまはただ おもひたえなむ とばかりを', shimo: 'ひとづてならで いふよしもがな', author: '左京大夫道雅', color: '青' },
  { n: 64, kami: 'あさぼらけ うぢのかはぎり たえだえに', shimo: 'あらはれわたる せぜのあじろぎ', author: '権中納言定頼', color: '緑' },
  { n: 65, kami: 'うらみわび ほさぬそでだに あるものを', shimo: 'こひにくちなむ なこそをしけれ', author: '相模', color: '橙' },
  { n: 66, kami: 'もろともに あはれとおもへ やまざくら', shimo: 'はなよりほかに しるひともなし', author: '前大僧正行尊', color: '桃' },
  { n: 67, kami: 'はるのよの ゆめばかりなる たまくらに', shimo: 'かひなくたたむ なこそをしけれ', author: '周防内侍', color: '黄' },
  { n: 68, kami: 'こころにも あらでうきよに ながらへば', shimo: 'こひしかるべき よはのつきかな', author: '三条院', color: '青' },
  { n: 69, kami: 'あらしふく みむろのやまの もみぢばは', shimo: 'たつたのかはの にしきなりけり', author: '能因法師', color: '緑' },
  { n: 70, kami: 'さびしさに やどをたちいでて ながむれば', shimo: 'いづこもおなじ あきのゆふぐれ', author: '良暹法師', color: '橙' },
  { n: 71, kami: 'ゆふされば かどたのいなば おとづれて', shimo: 'あしのまろやに あきかぜぞふく', author: '大納言経信', color: '桃' },
  { n: 72, kami: 'おとにきく たかしのはまの あだなみは', shimo: 'かけじやそでの ぬれもこそすれ', author: '祐子内親王家紀伊', color: '黄' },
  { n: 73, kami: 'たかさごの をのへのさくら さきにけり', shimo: 'とやまのかすみ たたずもあらなむ', author: '権中納言匡房', color: '青' },
  { n: 74, kami: 'うかりける ひとをはつせの やまおろしよ', shimo: 'はげしかれとは いのらぬものを', author: '源俊頼朝臣', color: '緑' },
  { n: 75, kami: 'ちぎりおきし させもがつゆを いのちにて', shimo: 'あはれことしの あきもいぬめり', author: '藤原基俊', color: '橙' },
  { n: 76, kami: 'わたのはら こぎいでてみれば ひさかたの', shimo: 'くもゐにまがふ おきつしらなみ', author: '法性寺入道前関白太政大臣', color: '桃' },
  { n: 77, kami: 'せをはやみ いはにせかるる たきがはの', shimo: 'われてもすゑに あはむとぞおもふ', author: '崇徳院', color: '黄' },
  { n: 78, kami: 'あはぢしま かよふちどりの なくこゑに', shimo: 'いくよねざめぬ すまのせきもり', author: '源兼昌', color: '青' },
  { n: 79, kami: 'あきかぜに たなびくくもの たえまより', shimo: 'もれいづるつきの かげのさやけさ', author: '左京大夫顕輔', color: '緑' },
  { n: 80, kami: 'ながからむ こころもしらず くろかみの', shimo: 'みだれてけさは ものをこそおもへ', author: '待賢門院堀河', color: '橙' },
  { n: 81, kami: 'ほととぎす なきつるかたを ながむれば', shimo: 'ただありあけの つきぞのこれる', author: '後徳大寺左大臣', color: '桃' },
  { n: 82, kami: 'おもひわび さてもいのちは あるものを', shimo: 'うきにたへぬは なみだなりけり', author: '道因法師', color: '黄' },
  { n: 83, kami: 'よのなかよ みちこそなけれ おもひいる', shimo: 'やまのおくにも しかぞなくなる', author: '皇太后宮大夫俊成', color: '青' },
  { n: 84, kami: 'ながらへば またこのごろや しのばれむ', shimo: 'うしとみしよぞ いまはこひしき', author: '藤原清輔朝臣', color: '緑' },
  { n: 85, kami: 'よもすがら ものおもふころは あけやらで', shimo: 'ねやのひまさへ つれなかりけり', author: '俊恵法師', color: '橙' },
  { n: 86, kami: 'なげけとて つきやはものを おもはする', shimo: 'かこちがほなる わがなみだかな', author: '西行法師', color: '桃' },
  { n: 87, kami: 'むらさめの つゆもまだひぬ まきのはに', shimo: 'きりたちのぼる あきのゆふぐれ', author: '寂蓮法師', color: '黄' },
  { n: 88, kami: 'なにはえの あしのかりねの ひとよゆゑ', shimo: 'みをつくしてや こひわたるべき', author: '皇嘉門院別当', color: '青' },
  { n: 89, kami: 'たまのをよ たえなばたえね ながらへば', shimo: 'しのぶることの よわりもぞする', author: '式子内親王', color: '緑' },
  { n: 90, kami: 'みせばやな をじまのあまの そでだにも', shimo: 'ぬれにぞぬれし いろはかはらず', author: '殷富門院大輔', color: '橙' },
  { n: 91, kami: 'きりぎりす なくやしもよの さむしろに', shimo: 'ころもかたしき ひとりかもねむ', author: '後京極摂政前太政大臣', color: '桃' },
  { n: 92, kami: 'わがそでは しほひにみえぬ おきのいしの', shimo: 'ひとこそしらね かわくまもなし', author: '二条院讃岐', color: '黄' },
  { n: 93, kami: 'よのなかは つねにもがもな なぎさこぐ', shimo: 'あまのをぶねの つなでかなしも', author: '鎌倉右大臣', color: '青' },
  { n: 94, kami: 'みよしのの やまのあきかぜ さよふけて', shimo: 'ふるさとさむく ころもうつなり', author: '参議雅経', color: '緑' },
  { n: 95, kami: 'おほけなく うきよのたみに おほふかな', shimo: 'わがたつそまに すみぞめのそで', author: '前大僧正慈円', color: '橙' },
  { n: 96, kami: 'はなさそふ あらしのにはの ゆきならで', shimo: 'ふりゆくものは わがみなりけり', author: '入道前太政大臣', color: '桃' },
  { n: 97, kami: 'こぬひとを まつほのうらの ゆふなぎに', shimo: 'やくやもしほの みもこがれつつ', author: '権中納言定家', color: '黄' },
  { n: 98, kami: 'かぜそよぐ ならのをがはの ゆふぐれは', shimo: 'みそぎぞなつの しるしなりける', author: '従二位家隆', color: '青' },
  { n: 99, kami: 'ひともをし ひともうらめし あぢきなく', shimo: 'よをおもふゆゑに ものおもふみは', author: '後鳥羽院', color: '緑' },
  { n: 100, kami: 'ももしきや ふるきのきばの しのぶにも', shimo: 'なほあまりある むかしなりけり', author: '順徳院', color: '橙' }
];

// ゲーム状態
let deck = [];
let index = 0;
let correctCount = 0;
let wrongCount = 0;
let currentMode = 'typing';
let currentFilter = 'all';
let answered = false;

const $ = id => document.getElementById(id);

function updateStats() {
  $('progress').textContent = `${Math.min(index + 1, deck.length)} / ${deck.length}`;
  $('correct-count').textContent = correctCount;
  $('wrong-count').textContent = wrongCount;
}
function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function start() {
  const mode = document.querySelector('input[name="mode"]:checked');
  const filter = document.querySelector('input[name="card-filter"]:checked');
  currentMode = mode ? mode.value : 'typing';
  currentFilter = filter ? filter.value : 'all';
  deck = shuffle(
    currentFilter === 'all'
      ? POEMS
      : POEMS.filter(p => p.color === currentFilter)
  );
  index = 0;
  correctCount = 0;
  wrongCount = 0;
  answered = false;
  updateStats();
  showQuestion();
  showScreen('game-screen');
}
function showQuestion() {
  if (index >= deck.length) {
    finishGame();
    return;
  }
  const p = deck[index];
  $('progress').textContent = `${index + 1} / ${deck.length}`;
  $('kami').textContent = p.kami;
  $('author').textContent = '';
  $('feedback').textContent = '';
  $('feedback').className = 'feedback';
  $('answer-area').innerHTML = '';
  $('check').disabled = currentMode === 'choice' || currentMode === 'cards';
  $('reveal').disabled = false;
  $('next').disabled = true;
  $('next').textContent = '次の問題 →';

  if (currentMode === 'typing') {
    const row = document.createElement('div');
    row.className = 'typing-row';
    const input = document.createElement('input');
    input.id = 'typed';
    input.placeholder = '下の句を入力…';
    input.autocomplete = 'off';
    row.appendChild(input);
    $('answer-area').appendChild(row);
    input.focus();
  } else if (currentMode === 'choice') {
    const choices = shuffle([
      p,
      ...shuffle(POEMS.filter(x => x.n !== p.n)).slice(0, 3)
    ]);
    choices.forEach(choice => {
      const button = document.createElement('button');
      button.className = 'choice-button';
      button.textContent = choice.shimo;
      button.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        if (choice.n === p.n) {
          correctCount++;
          $('feedback').textContent = '正解！';
          $('feedback').className = 'feedback correct';
        } else {
          wrongCount++;
          $('feedback').textContent = `不正解。正解は「${p.shimo}」です。`;
          $('feedback').className = 'feedback wrong';
        }
        updateStats();
        $('author').textContent = p.author;
        $('next').disabled = false;
        $('reveal').disabled = true;
        document.querySelectorAll('.choice-button').forEach(b => b.disabled = true);
      });
      $('answer-area').appendChild(button);
    });
  } else if (currentMode === 'cards') {
    const choices = shuffle([
      p,
      ...shuffle(POEMS.filter(x => x.n !== p.n)).slice(0, 3)
    ]);
    choices.forEach(choice => {
      const button = document.createElement('button');
      button.className = 'card-choice';
      button.textContent = choice.shimo;
      button.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        if (choice.n === p.n) {
          correctCount++;
          $('feedback').textContent = '正解！';
          $('feedback').className = 'feedback correct';
          button.classList.add('correct');
        } else {
          wrongCount++;
          $('feedback').textContent = `不正解。正解は「${p.shimo}」です。`;
          $('feedback').className = 'feedback wrong';
          button.classList.add('wrong');
          document.querySelectorAll('.card-choice').forEach(b => {
            if (b.textContent === p.shimo) b.classList.add('correct');
          });
        }
        updateStats();
        $('author').textContent = p.author;
        document.querySelectorAll('.card-choice').forEach(b => b.disabled = true);
        $('next').disabled = false;
        $('reveal').disabled = true;
      });
      $('answer-area').appendChild(button);
    });
  }
}
function normalizeAnswer(text) {
  return text
    .replace(/[ 　]/g, '')
    .replace(/[。、，．・]/g, '')
    .trim();
}
function checkTyped() {
  if (answered) return;
  const input = $('typed');
  if (!input) return;
  const answer = normalizeAnswer(input.value);
  const p = deck[index];
  const correct = normalizeAnswer(p.shimo);
  if (!answer) {
    $('feedback').textContent = '下の句を入力してください。';
    $('feedback').className = 'feedback wrong';
    return;
  }
  answered = true;
  if (answer === correct) {
    correctCount++;
    $('feedback').textContent = '正解！';
    $('feedback').className = 'feedback correct';
  } else {
    wrongCount++;
    $('feedback').textContent = `不正解。正解は「${p.shimo}」です。`;
    $('feedback').className = 'feedback wrong';
  }
  updateStats();
  $('author').textContent = p.author;
  $('check').disabled = true;
  $('reveal').disabled = true;
  $('next').disabled = false;
}
function reveal() {
  if (answered) return;
  const p = deck[index];
  answered = true;
  wrongCount++;
  $('feedback').textContent = `正解は「${p.shimo}」です。`;
  $('feedback').className = 'feedback wrong';
  $('author').textContent = p.author;
  updateStats();
  $('check').disabled = true;
  $('reveal').disabled = true;
  $('next').disabled = false;
}
function next() {
  if (!answered) return;
  if (index >= deck.length - 1) {
    finishGame();
    return;
  }
  index++;
  answered = false;
  updateStats();
  showQuestion();
}
function finishGame() {
  $('result-correct').textContent = correctCount;
  $('result-wrong').textContent = wrongCount;
  $('result-total').textContent = deck.length;
  showScreen('result-screen');
  if (correctCount > 0) {
    void submitRankingScore(correctCount);
  }
}
$('start').addEventListener('click', start);
$('check').addEventListener('click', () =>
  currentMode === 'typing' ? checkTyped() : check()
);
$('reveal').addEventListener('click', reveal);
$('next').addEventListener('click', next);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.toggle('hidden', screen.id !== id);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$('go-select').addEventListener('click', () => showScreen('select-screen'));
document.querySelectorAll('[data-screen]').forEach(button => {
  button.addEventListener('click', () => showScreen(button.dataset.screen));
});

// 実際の端末の日付から季節を決定
// 春3〜5月、夏6〜8月、秋9〜11月、冬12〜2月
function applySeason() {
  const month = new Date().getMonth() + 1;
  const season =
    month >= 3 && month <= 5 ? 'spring' :
    month >= 6 && month <= 8 ? 'summer' :
    month >= 9 && month <= 11 ? 'autumn' :
    'winter';
  const themes = {
    spring: {
      label: '春 · SAKURA',
      message: '花びら舞う季節に、一首ずつ。',
      foot: '春のしつらえ',
      symbol: '🌸',
      art: ['🌸', '🌸', '🌸']
    },
    summer: {
      label: '夏 · MATSURI',
      message: '祭りの灯りと、夏のことば。',
      foot: '夏祭りのしつらえ',
      symbol: '🏮',
      art: ['🎐', '🏮', '🎆']
    },
    autumn: {
      label: '秋 · MOMIJI',
      message: '色づく景色と、深まることば。',
      foot: '紅葉のしつらえ',
      symbol: '🍁',
      art: ['🍂', '🍁', '🍂']
    },
    winter: {
      label: '冬 · OSHŌGATSU',
      message: '新しい年を、和歌とともに。',
      foot: 'お正月のしつらえ',
      symbol: '🎍',
      art: ['🎍', '🌅', '🎍']
    }
  };
  const t = themes[season];
  document.body.dataset.season = season;
  $('season-label').textContent = t.label;
  $('season-message').textContent = t.message;
  $('season-foot').textContent = t.foot;
  $('season-symbol').textContent = t.symbol;
  $('season-art').innerHTML =
    t.art.map(x => `<span>${x}</span>`).join('');
}

document.getElementById('register-player').addEventListener('click', registerRankingPlayer);
document.getElementById('login-player').addEventListener('click', loginRankingPlayer);
document.getElementById('resend-confirmation')?.addEventListener('click', resendSignupConfirmation);
document.getElementById('logout-player').addEventListener('click', logoutRankingPlayer);
document.getElementById('refresh-ranking').addEventListener('click', loadRanking);
void initRanking();

// ランキング画面が見えている間だけ、15秒ごとに最新順位を取得する。
setInterval(() => {
  const rankingCard = document.querySelector('.ranking-card');
  if (!document.hidden && rankingCard && rankingCard.getClientRects().length > 0) {
    void loadRanking();
  }
}, 15000);

function updateRankingPeriod() {
  const el = document.getElementById('ranking-period');
  if (!el) return;
  const now = new Date();
  const jst = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
  const day = (jst.getDay() + 6) % 7;
  const monday = new Date(jst);
  monday.setDate(jst.getDate() - day);
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = d => `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`;
  el.textContent = `集計期間：${fmt(monday)} ～ ${fmt(sunday)}（日本時間）`;
}
updateRankingPeriod();
applySeason();
