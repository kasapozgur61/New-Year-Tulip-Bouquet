# С Новым годом нас, любимая

Saf siyah zemin üzerinde, piksel-mozaik (blocky shading) estetiğiyle prosedürel olarak çizilen pembe, mercan ve gül tonlarında lale buketi animasyonu. Sıfır sunucu bağımlılığıyla doğrudan GitHub Pages üzerinde yayınlanabilir.

## Özellikler
- **Tamamen prosedürel piksel lale buketi**: Katmanlı kraft kâğıt külah, saten kurdele ve fiyonk, yapraklar, saplar ve gölge/damar geçişli çoklu lale başları.
- **Akıcı animasyon**: Alttan yukarı kademeli açılış, yumuşak ışık ve renk geçişleri (açık pembe → derin mercan/gül → sıcak pastel) ve derinlikli süzülen pembe piksel yapraklar.
- **Etkileşim (360° Döndürme)**: Ekrana dokunup/sürükleyerek buketi kendi etrafında 360° döndürebilir ve ivmeli çevirme yapabilirsiniz; tek dokunuş/tıklama nazik bir yaprak dalgası oluşturur, çift dokunuş/tıklama açılış animasyonunu baştan oynatır.
- **Mobil öncelikli ve performans odaklı**: `100dvh` kaydırmasız düzen, `env(safe-area-inset-top)` güvenli alan desteği, `devicePixelRatio` ölçeklemesi ve arka plan sekmesinde (`visibilitychange`) otomatik duraklatma.

## Dosya Yapısı
```text
.
├── index.html
├── .nojekyll
├── README.md
└── src/
    ├── styles.css
    └── main.js
```

## GitHub Pages ile Yayınlama
1. Değişiklikleri GitHub deponuza gönderin (`main` dalına `git push`).
2. GitHub deposunda **Settings → Pages** bölümüne gidin.
3. **Build and deployment → Source** seçeneğini **Deploy from a branch** olarak belirleyin.
4. **Branch** olarak `main` ve klasör olarak `/ (root)` seçip **Save** butonuna tıklayın.
5. Birkaç dakika içinde siteniz `https://<kullanici-adi>.github.io/<depo-adi>/` adresinde yayında olacaktır.
