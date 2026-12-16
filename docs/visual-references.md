# 天安門廣場場景參考圖與特效參考影片

這些圖片用來核對[遊戲場景](prd/free-mode.md#場景比對)的布局、建築比例與視角。各圖拍攝或繪製的年代不同，不能合併視為某一天的實景。遊戲沒有使用這些圖片作為貼圖。

## 地圖與平面配置

- **廣場與周邊道路**：[圖片](https://cdn.britannica.com/82/129982-004-A7FC256A.gif) · [Britannica Kids](https://kids.britannica.com/students/article/Tiananmen-Square/609275)。先辨認長安街的東西走向，以及人民大會堂在西、博物館在東的相對位置。來源頁可能要求瀏覽器驗證。
- **北京中軸線平面示意圖**：[圖片](https://pic.cyol.com/img/20240727/img_96144edc3e94e46556ce6956da338138a1_c.jpg) · [中國青年報](https://m.cyol.com/gb/articles/2024-07/27/content_4wjPg4hWlw.html)。從北往南對照城樓、外金水橋、廣場與正陽門，確認哪些地標在同一條軸線上。這是示意圖，不用來量距。
- **廣場衛星圖**：[圖片](https://www.gmw.cn/images/2007-07/26/xin_57070426143179055534.jpg) · [光明網](https://www.gmw.cn/02sz/2007-06/01/content_646291.htm)。看兩側建築退縮的距離、綠地的長寬和中央鋪面的留白。對照[小地圖](../src/hud.ts)時，注意遊戲縮短了地標間距。

## 城樓與金水橋

- **城樓正面**：[圖片](https://upload.wikimedia.org/wikipedia/commons/4/43/Front_view_of_Tiananmen_gate_from_north_end_of_Tiananmen_Square.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Front_view_of_Tiananmen_gate_from_north_end_of_Tiananmen_Square.jpg)。對照[城樓模型](../src/gate.ts)的城台寬度、五個門洞、雙層屋簷和兩側旗列。中央肖像在遊戲中改為星形花飾。
- **城樓斜側面**：[圖片](https://upload.wikimedia.org/wikipedia/commons/5/50/Tiananmen_Square_%2854137047250%29.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Tiananmen_Square_%2854137047250%29.jpg)。從山牆和轉角觀察兩層屋簷各自伸出多遠，以及上層樓身相對於城台邊緣的位置。
- **金水橋近景**：[圖片](https://www.chinesehistorydigest.com/images/historic-sights/tiananmen-tower/panorama-tiananmen-gate-1280.jpg) · [Chinese History Digest](https://www.chinesehistorydigest.com/historic-sights/tiananmen-gate/gate-heavenly-peace)。看中央橋面的起伏、石欄杆的分段與望柱間距。近景透視強，不宜用來估算整座城樓的寬度。

## 廣場視角與周邊建築

- **從廣場朝北看城樓**：[圖片](https://upload.wikimedia.org/wikipedia/commons/9/99/Tian%27anmen_from_the_square_%2820200825114150%29.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Tian%27anmen_from_the_square_%2820200825114150%29.jpg)。與遊戲起始畫面對照，觀察石板接縫如何延伸到遠處，以及華表、路燈與城樓的相對高度。
- **從城樓朝南俯看廣場**：[圖片](https://upload.wikimedia.org/wikipedia/commons/6/66/200401-beijing-tianan-square-overview.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:200401-beijing-tianan-square-overview.jpg)。看長安街如何隔開城樓與廣場，以及紀念碑和兩側建築的前後關係。此圖朝南，左右方向與小地圖相反。
- **人民大會堂正面**：[圖片](https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/Great_Hall_of_the_People_%2854135740967%29.jpg/1280px-Great_Hall_of_the_People_%2854135740967%29.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Great_Hall_of_the_People_(54135740967).jpg)。看淺色立柱、深色窗格與寬階梯的比例，對照[西側立面](../src/world.ts)。
- **東側博物館舊照（1996 年）**：[圖片](https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fd/1996_-247-19a_Museums_of_the_Chinese_Revolution_and_of_Chinese_History.jpg/330px-1996_-247-19a_Museums_of_the_Chinese_Revolution_and_of_Chinese_History.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1996_-247-19a_Museums_of_the_Chinese_Revolution_and_of_Chinese_History.jpg)。看中央柱廊與兩端較高的量體，區分東西兩側建築。舊照不代表現今的完整立面。
- **人民英雄紀念碑與南側紀念堂**：[圖片](https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/Beijing%2C_Tiananmen_Square_%286169820273%29.jpg/1280px-Beijing%2C_Tiananmen_Square_%286169820273%29.jpg) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Beijing,_Tiananmen_Square_(6169820273).jpg)。看碑頂出簷、碑身和多層基座的寬度變化，以及紀念堂在碑後露出的高度。

## 開砲特效

以下影片只用來比較動畫節奏。開砲特效的貼圖和音效均由程式產生。

- [Blender Tank Muzzle Flash Simulation Tutorial（0:00–0:04）](https://www.youtube.com/watch?v=VrtS_j3fhRI)：看開場側視鏡頭。短促的亮光消失後，貼地的塵霧仍往外擴散。
- [World of Tanks 新舊音效與特效對照（10:29–11:03）](https://www.youtube.com/watch?v=gY0EO65dwHI&t=629s)：比較車旁的低層揚塵和前方較高的白煙，以及兩者散開後，視線恢復的速度。
