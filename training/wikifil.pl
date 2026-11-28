#!/usr/bin/perl
# Turn a Wikipedia XML dump (enwik9) into plain lowercase words, the same way text8 / fil9 were made
# (after Matt Mahoney's published description: keep only article text, drop markup, links, tables and
# references, spell digits as words, keep a-z only). Usage: perl wikifil.pl enwik9 > fil9
$/ = ">";
while (<>) {
  if (/<text /) { $text = 1; }
  if (/#redirect/i) { $text = 0; }
  if ($text) {
    if (/<\/text>/) { $text = 0; }
    s/<.*>//;
    s/&amp;/&/g;
    s/&lt;/</g;
    s/&gt;/>/g;
    s/<ref[^<]*<\/ref>//g;
    s/<[^>]*>//g;
    s/\[http:[^] ]*/[/g;
    s/\|thumb//ig;
    s/\|left//ig;
    s/\|right//ig;
    s/\|\d+px//ig;
    s/\[\[image:[^\[\]]*\|//ig;
    s/\[\[category:([^|\]]*)[^]]*\]\]/[[$1]]/ig;
    s/\[\[[a-z\-]*:[^\]]*\]\]//g;
    s/\[\[[^\|\]]*\|/[[/g;
    s/\{\{[^}]*\}\}//g;
    s/\{[^}]*\}//g;
    s/\[//g;
    s/\]//g;
    s/&[^;]*;/ /g;
    $_ = " $_ ";
    tr/A-Z/a-z/;
    s/0/ zero /g;
    s/1/ one /g;
    s/2/ two /g;
    s/3/ three /g;
    s/4/ four /g;
    s/5/ five /g;
    s/6/ six /g;
    s/7/ seven /g;
    s/8/ eight /g;
    s/9/ nine /g;
    tr/a-z/ /cs;
    chop;
    print $_;
  }
}
print "\n";
