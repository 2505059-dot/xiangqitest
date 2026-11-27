# 中国象棋 | Xiangqi Online

AWS EC2 / Docker Compose で動く、授業用のブラウザ中国象棋です。フロントエンドとサーバーを TypeScript で実装し、盤面を SVG で描画します。

## 機能

- ローカル二人対戦、オンライン二人対戦（6 桁のルームコード）
- CPU 対戦（紅方：プレイヤー、黒方：CPU）。TypeScript の2手読みと駒評価、ブラウザ Web Worker で実行
- 合法手表示、馬の脚・象の目・炮・河・九宮・飛び将・王手・詰み・合法手なしの判定
- サーバー側でオンライン着手を検証、Socket.IO で盤面同期
- 投了、同一ページでの一時切断からの再接続（ルーム情報はメモリ）
- オンライン完了対局の MariaDB 保存、履歴表示・棋譜再生
- スマートフォン対応、黒方視点の盤面回転

授業用簡易ルール：長将・長捉・千日手等の競技規則、時計、認証は実装していません。ブラウザ再読み込み・サーバー再起動後の対局復旧は未対応です。終了棋譜のみ永続化します。ローカル・CPU 対局は保存しません。CPU は簡易探索のみ（難易度選択なし）。

## EC2 起動手順

Docker と Compose がインストール済みであることを確認してください。以前の PHP コンテナがポート 80 を使用している場合、以下で Web のみ停止します（DB と既存データは変更しません）。

```sh
cd ~/docker-php86-sample
docker compose stop web
cd ~
git clone https://github.com/2505059-dot/xiangqitest.git
cd xiangqitest
cp .env.example .env
# 初回起動前に .env の DB_PASSWORD を変更してください
sed -i "s/^DB_PASSWORD=.*/DB_PASSWORD=$(openssl rand -hex 24)/" .env
docker compose up -d --build
docker compose ps
curl http://localhost/api/health
```

ブラウザで http://EC2-PUBLIC-IP/ にアクセスします。Security Group は TCP 80 を許可してください（授業用、可能なら許可 IP を限定）。DB ポートは公開しません。HTTP のため認証情報・個人情報を扱う用途には使わないでください。

新しいプロジェクトは独立した MariaDB 11 と名前付きボリュームを使用し、旧 PHP プロジェクトの DB を変更しません。

## 操作

CPU：CPU 対戦・新規を選択し、紅方の駒を操作。黒方は自動で着手します。
ローカル：駒を選択し、合法手の位置をクリック。
オンライン：一方がルームを作成し、もう一方がコードを入力して参加。紅方が先手。
履歴：終了対局を選択して前後の手を確認できます。

## 停止・再開

```sh
cd ~/xiangqitest
docker compose down
# 棋譜は名前付きボリュームに残ります。down -v は実行しないでください。
cd ~/docker-php86-sample
docker compose start web
```

## 開発

```sh
npm install
npm test
npm run build
```

Docker イメージのビルド時にも TypeScript コンパイルとルールの単体テストを実行します。

- Node.js 22 / Express / Socket.IO
- TypeScript / SVG / CSS
- MariaDB 11 / mysql2
- AWS EC2 / Docker Compose
